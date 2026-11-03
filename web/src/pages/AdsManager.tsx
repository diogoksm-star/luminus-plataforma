import { useState, useMemo } from 'react';
import { api, dt, money } from '../api';
import { Icon } from '../icons';
import { Badge, Empty, Field, Input, Link, PageHead, Spinner, Stat, Tabs, act, confirmAsk, navigate, useLoad } from '../ui';
import { RangePicker, ymd } from './Ads';
import { AdsAudiences, AdsLeads } from './AdsAudiences';
import { AdsConnections } from './AdsConnect';
import { AdsModal, PlatformBadge, StatusBadge, fromCents, toCents } from './AdsKit';
import { AdsRules } from './AdsRules';
import { AdsWizard } from './AdsWizard';
import { SortableGrid } from '../sortable/Sortable';

/**
 * Anúncios: criar e gerenciar campanhas no Meta Ads (Facebook/Instagram) e Google Ads.
 * Tudo é criado pausado e ativado sob confirmação.
 */

const TABS: [string, string][] = [
  ['campaigns', 'Campanhas'],
  ['audiences', 'Públicos'],
  ['leads', 'Leads'],
  ['rules', 'Regras'],
  ['connections', 'Conexões'],
];

const OPERATION_VIEWS: [string, string][] = [
  ['all', 'Todas'],
  ['leads', 'Leads & High Ticket'],
  ['sales', 'Vendas Diretas'],
  ['traffic', 'Tráfego & Engajamento'],
];

export function AdsManager({ path }: { path: string[] }) {
  const [first, id] = path;
  if (first === 'new' || first === 'edit') return <AdsWizard draftId={first === 'edit' ? id : undefined} />;
  const tab = TABS.some(([k]) => k === first) ? first! : 'campaigns';
  return (
    <div className="ads">
      <PageHead title="Anúncios" sub="Gestão integrada de tráfego pago na Meta e no Google — campanhas, métricas em tempo real e captura de leads.">
        {tab === 'campaigns' && (
          <button className="btn" data-tour="ads-new" onClick={() => navigate('ads/new')}>
            + Nova campanha
          </button>
        )}
      </PageHead>
      <Tabs tabs={TABS} value={tab} onChange={(v) => navigate(`ads/${v}`)} />
      {tab === 'campaigns' && <Campaigns />}
      {tab === 'audiences' && <AdsAudiences />}
      {tab === 'leads' && <AdsLeads />}
      {tab === 'rules' && <AdsRules />}
      {tab === 'connections' && <AdsConnections />}
    </div>
  );
}


const GOAL_LABELS: Record<string, string> = {
  OUTCOME_LEADS: 'Leads',
  LEAD_GENERATION: 'Leads',
  OUTCOME_SALES: 'Vendas',
  CONVERSIONS: 'Vendas',
  OUTCOME_TRAFFIC: 'Tráfego',
  LINK_CLICKS: 'Tráfego',
  OUTCOME_ENGAGEMENT: 'Engajamento',
  POST_ENGAGEMENT: 'Engajamento',
  OUTCOME_AWARENESS: 'Reconhecimento',
  BRAND_AWARENESS: 'Reconhecimento',
  REACH: 'Alcance',
};

function resultLabel(r: Row): string {
  const goal = (r.goal || '').toUpperCase();
  if (goal.includes('SALES') || goal.includes('CONVERSION') || goal.includes('PURCHASE')) return 'compras';
  if (goal.includes('TRAFFIC') || goal.includes('CLICKS')) return 'cliques';
  return 'leads';
}

function costHeader(opView: string): string {
  if (opView === 'sales') return 'CPA';
  if (opView === 'traffic') return 'CPC';
  if (opView === 'leads') return 'CPL';
  return 'Custo / Result.';
}

function resultHeader(opView: string): string {
  if (opView === 'sales') return 'Vendas (Meta / CRM)';
  if (opView === 'traffic') return 'Cliques (Meta)';
  if (opView === 'leads') return 'Leads (Meta / CRM)';
  return 'Resultados (Meta / CRM)';
}

const VIA: Record<string, string> = { mcp: 'Cliente MCP', agent: 'Agente IA', api_key: 'Chave de API', agency_key: 'Chave da Agência' };
const int = (v: number | null | undefined) => (v ?? 0).toLocaleString('pt-BR');
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

type Row = {
  key: string;
  id: string | null;
  remote_id: string | null;
  platform: 'meta' | 'google';
  name: string;
  goal?: string;
  kind?: string | null;
  status: string;
  managed: boolean;
  budget_cents: number | null;
  budget_type: 'daily' | 'lifetime' | null;
  currency: string;
  last_error: string | null;
  metrics: {
    spend_cents: number;
    impressions?: number;
    clicks: number;
    ctr: number | null;
    cpc_cents?: number | null;
    cpm_cents?: number | null;
    crm_leads: number;
    platform_leads: number;
    cpl_cents: number | null;
    cpl_platform_cents?: number | null;
    revenue_cents?: number;
    roas?: number | null;
    currency: string;
  } | null;
};

function Campaigns() {
  const [range, setRange] = useState({ from: ymd(new Date(Date.now() - 29 * 864e5)), to: ymd(new Date()) });
  const [busy, setBusy] = useState(false);
  const [opView, setOpView] = useState<'all' | 'leads' | 'sales' | 'traffic'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'draft'>('all');
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<'active_first' | 'spend_desc' | 'leads_desc' | 'cpl_asc' | 'ctr_desc' | 'clicks_desc' | 'name_asc'>('active_first');

  const qs = `from=${range.from}&to=${range.to}&model=last`;
  const { data, loading, reload } = useLoad(() => api.get(`/api/ads/campaigns?${qs}`), [qs]);
  const approvals = useLoad(() => api.get<any[]>('/api/ads/approvals').catch(() => []), []);
  const [dialog, setDialog] = useState<null | { kind: 'activate' | 'budget' | 'approve'; row?: Row; approval?: any }>(null);
  const anyConnected = data?.connected?.meta || data?.connected?.google;
  const ref = (r: Row) => r.id ?? `${r.platform}:${r.remote_id}`;

  const refresh = async () => {
    setBusy(true);
    await act(async () => {
      await api.get(`/api/ads/campaigns?${qs}&refresh=1`);
      await api.post('/api/ads/sync', {}).catch(() => null);
    }, 'Dados atualizados da Meta');
    setBusy(false);
    void reload();
    void approvals.reload();
  };

  const run = async (fn: () => Promise<any>, ok: string) => {
    const r = await act(fn, ok);
    void reload();
    void approvals.reload();
    return r;
  };

  const tot = data?.totals;

  // Counts for status
  const rawCampaigns: Row[] = data?.campaigns ?? [];
  const countActive = rawCampaigns.filter((c) => c.status === 'active').length;
  const countPaused = rawCampaigns.filter((c) => c.status === 'paused').length;
  const countDraft = rawCampaigns.filter((c) => c.status === 'draft' || c.status === 'error').length;

  // Best performing active campaign for "Onde mexo hoje?"
  const topCampaign = useMemo(() => {
    if (!rawCampaigns.length) return null;
    const activeWithLeads = rawCampaigns.filter((c) => c.status === 'active' && ((c.metrics?.platform_leads || 0) > 0 || (c.metrics?.crm_leads || 0) > 0));
    if (activeWithLeads.length) {
      return [...activeWithLeads].sort((a, b) => (b.metrics?.platform_leads || 0) - (a.metrics?.platform_leads || 0))[0];
    }
    const anyActive = rawCampaigns.filter((c) => c.status === 'active');
    if (anyActive.length) return anyActive[0];
    return null;
  }, [rawCampaigns]);

  // Filtered and sorted campaigns
  const filteredCampaigns = useMemo(() => {
    let list = [...rawCampaigns];

    // Filter by operation view
    if (opView === 'leads') {
      list = list.filter((c) => (c.metrics?.platform_leads || 0) > 0 || (c.metrics?.crm_leads || 0) > 0 || /lead|capt|lv03|imers/i.test(c.name) || /lead/i.test(c.goal || ''));
    } else if (opView === 'sales') {
      list = list.filter((c) => (c.metrics?.revenue_cents || 0) > 0 || /conv|venda|compra|checkout|shop/i.test(c.name) || /sale|purchase/i.test(c.goal || ''));
    } else if (opView === 'traffic') {
      list = list.filter((c) => (c.metrics?.clicks || 0) > 0 || /trafego|clique|visita/i.test(c.name) || /traffic/i.test(c.goal || ''));
    }

    // Filter by status
    if (statusFilter === 'active') list = list.filter((c) => c.status === 'active');
    else if (statusFilter === 'paused') list = list.filter((c) => c.status === 'paused');
    else if (statusFilter === 'draft') list = list.filter((c) => c.status === 'draft' || c.status === 'error' || c.status === 'publishing');

    // Filter by search keyword
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((c) => c.name.toLowerCase().includes(q) || (c.remote_id && c.remote_id.includes(q)));
    }

    // Sort
    list.sort((a, b) => {
      const ma = a.metrics;
      const mb = b.metrics;
      switch (sortField) {
        case 'active_first': {
          if (a.status === 'active' && b.status !== 'active') return -1;
          if (b.status === 'active' && a.status !== 'active') return 1;
          return (mb?.spend_cents || 0) - (ma?.spend_cents || 0);
        }
        case 'spend_desc':
          return (mb?.spend_cents || 0) - (ma?.spend_cents || 0);
        case 'leads_desc': {
          const la = (ma?.crm_leads || 0) + (ma?.platform_leads || 0);
          const lb = (mb?.crm_leads || 0) + (mb?.platform_leads || 0);
          return lb - la;
        }
        case 'cpl_asc': {
          const cpla = ma?.cpl_cents ?? ma?.cpl_platform_cents ?? (ma?.platform_leads ? ma.spend_cents / ma.platform_leads : 9999999);
          const cplb = mb?.cpl_cents ?? mb?.cpl_platform_cents ?? (mb?.platform_leads ? mb.spend_cents / mb.platform_leads : 9999999);
          return cpla - cplb;
        }
        case 'ctr_desc':
          return (mb?.ctr || 0) - (ma?.ctr || 0);
        case 'clicks_desc':
          return (mb?.clicks || 0) - (ma?.clicks || 0);
        case 'name_asc':
          return a.name.localeCompare(b.name);
        default:
          return 0;
      }
    });

    return list;
  }, [rawCampaigns, opView, statusFilter, search, sortField]);

  // Overall effective CPL
  const overallCpl = tot?.cpl_cents != null
    ? money(tot.cpl_cents)
    : tot?.platform_leads
    ? `${money(Math.round(tot.spend_cents / tot.platform_leads))} (Meta)`
    : '–';

  return (
    <>
      {(approvals.data ?? []).length > 0 && (
        <div className="card ads-approvals" data-tour="ads-approvals">
          <h2>Aprovações Pendentes ({approvals.data!.length})</h2>
          <p className="muted small">Alterações de orçamento solicitadas por chaves de API, MCP ou IA exigem confirmação expressa antes de entrar no ar.</p>
          {approvals.data!.map((a) => (
            <div key={a.id} className="ads-approval">
              <div>
                <strong>{a.summary}</strong>
                <div className="muted small">
                  Solicitado via {VIA[a.requested_via] ?? a.requested_via ?? 'API'}{a.requested_by_name && a.requested_by_name !== VIA[a.requested_via] ? ` (${a.requested_by_name})` : ''} · {dt(a.created_at)} · válido até {dt(a.expires_at)}
                </div>
              </div>
              <div className="actions">
                <button className="btn small" onClick={() => setDialog({ kind: 'approve', approval: a })}>
                  Revisar & Aprovar
                </button>
                <button className="btn small secondary" onClick={() => confirmAsk('Recusar solicitação? Nenhuma alteração será feita na campanha.') && run(() => api.post(`/api/ads/approvals/${a.id}/reject`, {}), 'Recusado')}>
                  Recusar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Date Range Picker + Refresh */}
      <RangePicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })}>
        <button className="btn secondary attr-export" disabled={busy} onClick={refresh} title="Atualizar dados de tráfego, orçamentos e conversões da Meta">
          <Icon name="refresh" /> {busy ? 'Atualizando…' : 'Atualizar Meta'}
        </button>
      </RangePicker>

      {loading && !data ? (
        <Spinner />
      ) : (
        <>
          {data && !anyConnected && (
            <Empty action={<Link to="ads/connections" className="btn">Conectar conta de anúncios</Link>} tour="ads-empty">
              Conecte sua conta do Meta Ads ou Google Ads para visualizar o funil de tráfego e gerenciar campanhas.
            </Empty>
          )}

          {data && Object.entries(data.errors ?? {}).map(([p, e]) => (
            <p key={p} style={{ color: 'var(--red)' }}>
              {p === 'meta' ? 'Meta' : 'Google'}: {String(e)}
            </p>
          ))}

          {/* KPI Summary Cards: Responde "Quanto gastei e o que gerou?" */}
          {tot && data.campaigns.length > 0 && (
            <SortableGrid id="ads-manager.stats" className="stats">
              <Stat
                label="Investimento Total"
                value={money(tot.spend_cents)}
                sub={`CPM Médio: ${tot.cpm_cents ? money(tot.cpm_cents) : (tot.impressions ? money(Math.round((tot.spend_cents / tot.impressions) * 1000)) : '–')}`}
              />
              <Stat
                label="Tráfego & Eficiência"
                value={`${int(tot.clicks)} cliques`}
                sub={`CTR: ${pct(tot.ctr ?? (tot.impressions ? (tot.clicks / tot.impressions) * 100 : null))} · CPC: ${tot.cpc_cents ? money(tot.cpc_cents) : (tot.clicks ? money(Math.round(tot.spend_cents / tot.clicks)) : '–')}`}
              />
              <Stat
                label={opView === 'sales' ? 'Vendas & Compras' : opView === 'traffic' ? 'Cliques na Meta' : 'Resultados da Meta'}
                value={opView === 'traffic' ? `${int(tot.clicks)} cliques` : `${int(tot.platform_leads)} ${opView === 'sales' ? 'vendas' : 'leads'}`}
                sub={`${int(tot.crm_leads)} validados no CRM · ${int(tot.clicks)} cliques`}
              />
              <Stat
                label={costHeader(opView)}
                value={tot?.platform_leads ? money(Math.round(tot.spend_cents / tot.platform_leads)) : (tot?.cpl_cents ? money(tot.cpl_cents) : '–')}
                sub="Investimento ÷ Resultados da Meta"
              />
              <Stat
                label="Receita & ROAS"
                value={tot.revenue_cents > 0 && tot.roas ? `${tot.roas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}×` : 'Sem dados de receita'}
                sub={tot.revenue_cents > 0 ? `Receita: ${money(tot.revenue_cents)}` : 'Aguardando checkout/vendas no CRM'}
              />
            </SortableGrid>
          )}

          {/* Destaque de Decisão: Responde "Onde eu mexo hoje?" */}
          {topCampaign && (
            <div
              className="card"
              style={{
                padding: '14px 18px',
                marginTop: 16,
                marginBottom: 20,
                background: 'var(--card, #fff)',
                borderLeft: '4px solid #2563eb',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>🎯 Destaque de Performance: <strong>{topCampaign.name}</strong></span>
                  <StatusBadge status={topCampaign.status} />
                </div>
                <div className="muted small" style={{ marginTop: 4, lineHeight: 1.5 }}>
                  Campanha com maior tração: gerou <strong>{topCampaign.metrics?.platform_leads || 0} leads</strong> na Meta a{' '}
                  <strong>{topCampaign.metrics?.cpl_platform_cents ? money(topCampaign.metrics.cpl_platform_cents) : (topCampaign.metrics?.platform_leads ? money(Math.round(topCampaign.metrics.spend_cents / topCampaign.metrics.platform_leads)) : '–')}</strong> por lead
                  {tot?.platform_leads && topCampaign.metrics?.platform_leads ? ` (${Math.round((topCampaign.metrics.platform_leads / tot.platform_leads) * 100)}% de todo o resultado da conta)` : ''}.
                  {tot?.platform_leads > 0 && tot?.crm_leads === 0 && (
                    <span style={{ display: 'block', color: '#b45309', marginTop: 2 }}>
                      ⚠️ <em>Atenção: Os leads foram gerados na página externa. Valide o recebimento no CRM/WhatsApp antes de escalar o orçamento.</em>
                    </span>
                  )}
                </div>
              </div>
              {topCampaign.status === 'active' && (
                <button className="btn small secondary" onClick={() => setDialog({ kind: 'budget', row: topCampaign })}>
                  Ajustar Orçamento
                </button>
              )}
            </div>
          )}

          {data && anyConnected && data.campaigns.length === 0 && (
            <Empty action={<button className="btn" onClick={() => navigate('ads/new')}>Criar primeira campanha</button>}>
              Nenhuma campanha encontrada neste período. Crie uma nova campanha ou selecione um intervalo de datas maior.
            </Empty>
          )}

          {data && data.campaigns.length > 0 && (
            <>
              {/* Controles de Visão de Operação */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                {OPERATION_VIEWS.map(([vKey, vLabel]) => (
                  <button
                    key={vKey}
                    className={`btn small ${opView === vKey ? '' : 'secondary'}`}
                    style={opView === vKey ? { fontWeight: 600 } : {}}
                    onClick={() => setOpView(vKey as any)}
                  >
                    {vLabel}
                  </button>
                ))}
              </div>

              {/* Barra de Filtros e Busca */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 240px' }}>
                  <Input
                    placeholder="Buscar por nome ou ID da campanha…"
                    value={search}
                    onChange={setSearch}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span className="muted small">Status:</span>
                  <select
                    className="btn small secondary"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as any)}
                    style={{ padding: '6px 10px', borderRadius: 6 }}
                  >
                    <option value="all">Todos ({rawCampaigns.length})</option>
                    <option value="active">Ativas ({countActive})</option>
                    <option value="paused">Pausadas ({countPaused})</option>
                    <option value="draft">Rascunhos ({countDraft})</option>
                  </select>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span className="muted small">Ordenar:</span>
                  <select
                    className="btn small secondary"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as any)}
                    style={{ padding: '6px 10px', borderRadius: 6 }}
                  >
                    <option value="active_first">Ativas primeiro</option>
                    <option value="spend_desc">Maior Investimento</option>
                    <option value="leads_desc">Mais Leads / Conversões</option>
                    <option value="cpl_asc">Menor CPL (Mais barata)</option>
                    <option value="ctr_desc">Maior CTR (%)</option>
                    <option value="clicks_desc">Mais Cliques</option>
                    <option value="name_asc">Nome (A–Z)</option>
                  </select>
                </div>
              </div>

              {/* Tabela de Campanhas com Dados Frios Completos */}
              <div className="table-wrap" data-tour="ads-table">
                <table className="t ads-table">
                  <thead>
                    <tr>
                      <th>Campanha</th>
                      <th>Status</th>
                      <th className="num">Orçamento</th>
                      <th className="num">Gasto</th>
                      <th className="num">Impressões</th>
                      <th className="num">CPM</th>
                      <th className="num">Cliques</th>
                      <th className="num">CTR</th>
                      <th className="num">CPC</th>
                      <th className="num">{resultHeader(opView)}</th>
                      <th className="num">{costHeader(opView)}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCampaigns.map((r) => {
                      const draft = r.status === 'draft' || r.status === 'error' || r.status === 'publishing';
                      const m = r.metrics;
                      const cpm = m?.cpm_cents != null
                        ? money(m.cpm_cents, m.currency)
                        : (m?.spend_cents && m?.impressions ? money(Math.round((m.spend_cents / m.impressions) * 1000), m.currency) : '–');
                      const cpc = m?.cpc_cents != null
                        ? money(m.cpc_cents, m.currency)
                        : (m?.spend_cents && m?.clicks ? money(Math.round(m.spend_cents / m.clicks), m.currency) : '–');
                      const cpl = m?.cpl_cents != null
                        ? money(m.cpl_cents, m.currency)
                        : (m?.platform_leads ? `${money(Math.round(m.spend_cents / m.platform_leads), m.currency)}*` : '–');

                      return (
                        <tr key={r.key} style={r.status === 'active' ? { background: 'rgba(34, 197, 94, 0.03)' } : {}}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <PlatformBadge platform={r.platform} />
                              <strong>{r.name}</strong>
                            </div>
                            <div className="muted small" style={{ fontSize: 11, marginTop: 2 }}>
                              {r.remote_id && <span>ID: {r.remote_id}</span>}
                              {!r.managed && r.status !== 'ended' && <span> · da conta de anúncios</span>}
                              {r.goal && <span> · {GOAL_LABELS[r.goal] ?? r.goal}</span>}
                            </div>
                            {r.last_error && <div className="small" style={{ color: 'var(--red)', marginTop: 2 }}>{r.last_error}</div>}
                          </td>
                          <td>
                            <StatusBadge status={r.status} />
                          </td>
                          <td className="num">{r.budget_cents ? `${money(r.budget_cents, r.currency)}${r.budget_type === 'lifetime' ? ' total' : ' / dia'}` : '–'}</td>
                          <td className="num">{m ? money(m.spend_cents, m.currency) : '–'}</td>
                          <td className="num">{m?.impressions ? int(m.impressions) : '–'}</td>
                          <td className="num">{cpm}</td>
                          <td className="num">{m?.clicks ? int(m.clicks) : '–'}</td>
                          <td className="num">{m ? pct(m.ctr) : '–'}</td>
                          <td className="num">{cpc}</td>
                          <td className="num">
                            {m ? (
                              <div>
                                <strong style={{ fontSize: 13, color: m.platform_leads > 0 ? 'var(--text, #0f172a)' : 'inherit' }}>
                                  {m.platform_leads} {resultLabel(r)}
                                </strong>
                                <span className="muted small" style={{ display: 'block', fontSize: 11, marginTop: 1 }}>
                                  {m.crm_leads > 0 ? (
                                    <span style={{ color: '#16a34a' }}>✓ {m.crm_leads} no CRM</span>
                                  ) : (
                                    <span style={{ color: '#94a3b8' }}>0 no CRM</span>
                                  )}
                                </span>
                              </div>
                            ) : '–'}
                          </td>
                          <td className="num">
                            {cpl !== '–' ? <strong>{cpl}</strong> : '–'}
                          </td>
                          <td className="ads-actions">
                            {draft ? (
                              <>
                                <button className="btn small secondary" onClick={() => navigate(`ads/edit/${r.id}`)}>
                                  {r.status === 'error' ? 'Corrigir' : 'Continuar'}
                                </button>
                                <button className="btn small ghost" onClick={() => confirmAsk(`Excluir rascunho “${r.name}”?`) && run(() => api.del(`/api/ads/campaigns/${r.id}`), 'Excluído')}>
                                  Excluir
                                </button>
                              </>
                            ) : r.status === 'ended' ? null : (
                              <>
                                {r.status === 'active' ? (
                                  <button className="btn small secondary" onClick={() => run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(ref(r))}/status`, { status: 'paused' }), 'Pausado')}>
                                    Pausar
                                  </button>
                                ) : (
                                  <button className="btn small" onClick={() => setDialog({ kind: 'activate', row: r })}>
                                    Ativar
                                  </button>
                                )}
                                <button className="btn small secondary" onClick={() => setDialog({ kind: 'budget', row: r })}>
                                  Orçamento
                                </button>
                                {r.managed && r.id && (
                                  <button className="btn small ghost" title="Copiar como novo rascunho" onClick={async () => { const c = await run(() => api.post(`/api/ads/campaigns/${r.id}/duplicate`, {}), 'Cópia como rascunho criada'); if (c?.id) navigate(`ads/edit/${c.id}`); }}>
                                    Duplicar
                                  </button>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {data?.campaigns?.length > 0 && (
            <p className="muted small" style={{ marginTop: 16 }}>
              * CPL da Meta calculado a partir dos eventos de conversão e cadastros reportados pela plataforma. Leads no CRM são integrados via webhook (Lead Ads nativo) ou parâmetros <code>utm_campaign</code> no site.
            </p>
          )}
        </>
      )}

      {dialog?.kind === 'activate' && dialog.row && (
        <ActivateDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={async () => {
            const r = dialog.row!;
            setDialog(null);
            await run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(r.id ?? `${r.platform}:${r.remote_id}`)}/status`, { status: 'active', confirm: true }), 'Campanha ativada');
          }}
        />
      )}
      {dialog?.kind === 'budget' && dialog.row && (
        <BudgetDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={async (cents) => {
            const r = dialog.row!;
            setDialog(null);
            await run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(r.id ?? `${r.platform}:${r.remote_id}`)}/budget`, { amount_cents: cents, type: r.budget_type ?? undefined, confirm: true }), 'Orçamento atualizado');
          }}
        />
      )}
      {dialog?.kind === 'approve' && dialog.approval && (
        <AdsModal
          title="Revisar aprovação"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn secondary" onClick={() => setDialog(null)}>
                Cancelar
              </button>
              <button
                className="btn"
                data-tour="ads-approve"
                onClick={async () => {
                  const a = dialog.approval;
                  setDialog(null);
                  await run(() => api.post(`/api/ads/approvals/${a.id}/approve`, {}), 'Aprovado e executado');
                }}
              >
                Aprovar e executar
              </button>
            </>
          }
        >
          <p>
            <strong>{dialog.approval.summary}</strong>
          </p>
          <p className="muted">
            Solicitado via {VIA[dialog.approval.requested_via] ?? 'API'}{dialog.approval.requested_by_name && dialog.approval.requested_by_name !== VIA[dialog.approval.requested_via] ? ` (${dialog.approval.requested_by_name})` : ''}. Ao aprovar, o ajuste será executado imediatamente na plataforma ({dialog.approval.platform === 'meta' ? 'Meta' : 'Google'}) e registrado no log de auditoria.
          </p>
        </AdsModal>
      )}
    </>
  );
}

function ActivateDialog({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const budget = row.budget_cents ? `${money(row.budget_cents, row.currency)} ${row.budget_type === 'lifetime' ? 'total' : 'por dia'}` : 'o orçamento configurado';
  return (
    <AdsModal
      title="Ativar campanha?"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn" data-tour="ads-confirm" onClick={onDone}>
            Sim, ativar agora
          </button>
        </>
      }
    >
      <p>
        A campanha <strong>“{row.name}”</strong> na plataforma {row.platform === 'meta' ? 'Meta (Facebook & Instagram)' : 'Google Ads'} será ativada.
      </p>
      <p>
        A partir da ativação, haverá <strong>veiculação e investimento real</strong> — até {budget}. Você pode pausar a campanha a qualquer momento.
      </p>
    </AdsModal>
  );
}

function BudgetDialog({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: (cents: number) => void }) {
  const [v, setV] = useState(fromCents(row.budget_cents));
  const cents = toCents(v);
  const unit = row.budget_type === 'lifetime' ? 'total' : 'por dia';
  return (
    <AdsModal
      title="Alterar orçamento"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn" disabled={!cents || cents === row.budget_cents} onClick={() => onDone(cents)}>
            Salvar orçamento
          </button>
        </>
      }
    >
      <Field label={`Novo orçamento (${unit})`} hint={row.budget_cents ? `Atual: ${money(row.budget_cents, row.currency)} ${unit}` : 'Orçamento atual desconhecido — clique em Atualizar Meta'}>
        <Input inputMode="decimal" value={v} onChange={setV} autoFocus />
      </Field>
      {cents > 0 && row.budget_cents && cents !== row.budget_cents && (
        <p className={cents > row.budget_cents ? '' : 'muted'}>
          {cents > row.budget_cents ? <Badge tone="yellow">Aumento de investimento</Badge> : <Badge tone="green">Redução de investimento</Badge>} “{row.name}”: {money(row.budget_cents, row.currency)} → <strong>{money(cents, row.currency)}</strong> {unit}
        </p>
      )}
      <p className="muted small">O limite diário da subconta será respeitado. A alteração é sincronizada imediatamente com a Meta e registrada no histórico da agência.</p>
    </AdsModal>
  );
}
