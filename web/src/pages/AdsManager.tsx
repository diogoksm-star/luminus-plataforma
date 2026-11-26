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
    mqls?: number;
    cost_per_mql_cents?: number | null;
    appointments?: number;
    cost_per_appointment_cents?: number | null;
    deals_won?: number;
    cac_cents?: number | null;
    cpl_cents: number | null;
    cpl_platform_cents?: number | null;
    revenue_cents?: number;
    deal_value_cents?: number;
    effective_revenue_cents?: number;
    roas?: number | null;
    roas_type?: 'paid' | 'pipeline' | 'none';
    currency: string;
  } | null;
};

function JarvisAdAlerts({
  campaigns,
  totals,
  onOpenBudget,
  onOpenFunnel,
  onOpenUtmDiagnostic,
}: {
  campaigns: Row[];
  totals: any;
  onOpenBudget: (r: Row) => void;
  onOpenFunnel: (r: Row) => void;
  onOpenUtmDiagnostic: (r?: Row) => void;
}) {
  const activeWithLeads = campaigns.filter(
    (c) => c.status === 'active' && ((c.metrics?.platform_leads || 0) > 0 || (c.metrics?.crm_leads || 0) > 0)
  );

  const scaleCandidate = useMemo(() => {
    if (!activeWithLeads.length) {
      const anyActive = campaigns.filter((c) => c.status === 'active');
      return anyActive.length ? anyActive[0] : null;
    }
    return [...activeWithLeads].sort((a, b) => {
      const cpla = a.metrics?.cpl_platform_cents ?? (a.metrics?.platform_leads ? a.metrics.spend_cents / a.metrics.platform_leads : 999999);
      const cplb = b.metrics?.cpl_platform_cents ?? (b.metrics?.platform_leads ? b.metrics.spend_cents / b.metrics.platform_leads : 999999);
      return cpla - cplb;
    })[0];
  }, [campaigns, activeWithLeads]);

  const trackingAlert = (totals?.platform_leads || 0) > 0 && (totals?.crm_leads || 0) === 0;
  const bleedCampaigns = campaigns.filter(
    (c) => c.status === 'active' && (c.metrics?.spend_cents || 0) > 10000 && (c.metrics?.platform_leads || 0) === 0 && (c.metrics?.crm_leads || 0) === 0
  );

  const askJarvis = (promptText: string) => {
    window.dispatchEvent(new CustomEvent('pghl:agent', { detail: { prompt: promptText } }));
  };

  const avgCpl = totals?.platform_leads ? Math.round(totals.spend_cents / totals.platform_leads) : 0;
  const candLeads = scaleCandidate?.metrics?.platform_leads || 0;
  const candCpl = scaleCandidate?.metrics?.cpl_platform_cents ?? (candLeads ? Math.round(scaleCandidate!.metrics!.spend_cents / candLeads) : 0);
  const candShare = totals?.platform_leads && candLeads ? Math.round((candLeads / totals.platform_leads) * 100) : 0;

  return (
    <div
      className="card"
      style={{
        padding: '16px 20px',
        marginTop: 16,
        marginBottom: 20,
        background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
        border: '1px solid #e2e8f0',
        borderRadius: 12,
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid #edf2f7', paddingBottom: 12, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 22 }}>🤖</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>Jarvis AI · Diagnóstico & Alertas Estratégicos</span>
              <Badge tone="yellow">Gemini Ativo</Badge>
            </div>
            <div className="muted small" style={{ fontSize: 12 }}>
              Monitoramento contínuo de custo por lead, verificação Meta × CRM e oportunidades de escala.
            </div>
          </div>
        </div>
        <button
          className="btn small secondary"
          style={{ display: 'flex', alignItems: 'center', gap: 6, borderColor: '#cbd5e1' }}
          onClick={() =>
            askJarvis(
              `Jarvis, elabore uma análise executiva dos anúncios da conta atual:
- Investimento Total: ${money(totals?.spend_cents || 0)}
- Leads na Meta: ${totals?.platform_leads || 0} (CPL Médio: ${avgCpl ? money(avgCpl) : '–'})
- Leads no CRM: ${totals?.crm_leads || 0}
${scaleCandidate ? `- Campanha Destaque: "${scaleCandidate.name}" (${candLeads} leads a ${money(candCpl)} por lead, ${candShare}% da conta)` : ''}
Quais devem ser as prioridades operacionais para escalar e corrigir o rastreamento?`
            )
          }
          title="Abrir o assistente Jarvis para conversar sobre estes anúncios"
        >
          <span>💬</span> <strong>Perguntar ao Jarvis</strong>
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        {scaleCandidate && (
          <div style={{ padding: '12px 16px', background: '#ffffff', borderRadius: 8, border: '1px solid #bfdbfe', borderLeft: '4px solid #2563eb' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: '#1d4ed8' }}>🚀 Oportunidade de Escala</span>
              <StatusBadge status={scaleCandidate.status} />
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>{scaleCandidate.name}</div>
            <div className="muted small" style={{ marginTop: 4, lineHeight: 1.5 }}>
              Gerou <strong>{candLeads} leads</strong> a <strong>{money(candCpl)}</strong> por lead ({candShare}% do volume total). Custo{' '}
              {avgCpl > candCpl ? `${(avgCpl / candCpl).toFixed(1)}× menor que a média (${money(avgCpl)})` : 'altamente competitivo'}.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="btn small" onClick={() => onOpenBudget(scaleCandidate)}>
                Ajustar Orçamento (+20%)
              </button>
              <button className="btn small secondary" onClick={() => onOpenFunnel(scaleCandidate)}>
                Ver Funil
              </button>
            </div>
          </div>
        )}

        {trackingAlert ? (
          <div style={{ padding: '12px 16px', background: '#fffbeb', borderRadius: 8, border: '1px solid #fde68a', borderLeft: '4px solid #d97706' }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: '#b45309' }}>⚠️ Alerta de Rastreamento (Meta × CRM)</span>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#78350f', marginTop: 2 }}>{totals.platform_leads} leads na Meta · 0 no CRM</div>
            <div className="small" style={{ color: '#92400e', marginTop: 4, lineHeight: 1.5 }}>
              A captação está gerando resultados na Meta, mas nenhum contato foi vinculado às UTMs do CRM. Verifique se o formulário da landing page está capturando `utm_campaign`.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="btn small secondary" onClick={() => onOpenUtmDiagnostic(scaleCandidate || undefined)}>
                Ver Diagnóstico & Modelo UTM
              </button>
            </div>
          </div>
        ) : (
          <div style={{ padding: '12px 16px', background: '#f0fdf4', borderRadius: 8, border: '1px solid #bbf7d0', borderLeft: '4px solid #16a34a' }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: '#15803d' }}>✓ Atribuição CRM Ativa</span>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#166534', marginTop: 2 }}>{totals?.crm_leads || 0} leads validados no CRM</div>
            <div className="small" style={{ color: '#14532d', marginTop: 4, lineHeight: 1.5 }}>
              Parâmetros UTM ativos associando contatos ao tráfego. Funil comercial completo (MQLs, Agendamentos e Vendas) habilitado.
            </div>
          </div>
        )}

        {bleedCampaigns.length > 0 && (
          <div style={{ padding: '12px 16px', background: '#fef2f2', borderRadius: 8, border: '1px solid #fecaca', borderLeft: '4px solid #dc2626' }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: '#b91c1c' }}>🛑 Alerta de Sangria Preventiva</span>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#991b1b', marginTop: 2 }}>
              {bleedCampaigns[0].name} ({money(bleedCampaigns[0].metrics?.spend_cents || 0)} gastos)
            </div>
            <div className="small" style={{ color: '#7f1d1d', marginTop: 4, lineHeight: 1.5 }}>
              Campanha ativa consumindo verba sem registrar conversões no período. Avalie testar novo criativo ou pausar preventivamente.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="btn small secondary" onClick={() => onOpenBudget(bleedCampaigns[0])}>
                Revisar Orçamento
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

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
  const [dialog, setDialog] = useState<null | { kind: 'activate' | 'budget' | 'approve' | 'funnel'; row?: Row; approval?: any }>(null);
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
      list = list.filter((c) => (c.metrics?.revenue_cents || 0) > 0 || (c.metrics?.platform_leads || 0) > 0 || (c.metrics?.deals_won || 0) > 0 || /conv|venda|compra|checkout|shop|dr/i.test(c.name) || /sale|purchase/i.test(c.goal || ''));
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
              {opView === 'leads' ? (
                <>
                  <Stat
                    label="Leads (Meta × CRM)"
                    value={`${int(tot.platform_leads)} na Meta`}
                    sub={`${int(tot.crm_leads)} no CRM · CPL Meta: ${tot.platform_leads ? money(Math.round(tot.spend_cents / tot.platform_leads)) : '–'}`}
                  />
                  <Stat
                    label="Qualificação (MQL)"
                    value={`${int(tot.mqls)} MQLs`}
                    sub={`Custo/MQL: ${tot.cost_per_mql_cents ? money(tot.cost_per_mql_cents) : (tot.mqls ? money(Math.round(tot.spend_cents / tot.mqls)) : '–')}`}
                  />
                  <Stat
                    label="Agendamentos"
                    value={`${int(tot.appointments)} reuniões`}
                    sub={`Custo/Agend.: ${tot.cost_per_appointment_cents ? money(tot.cost_per_appointment_cents) : (tot.appointments ? money(Math.round(tot.spend_cents / tot.appointments)) : '–')}`}
                  />
                  <Stat
                    label="Vendas & CAC"
                    value={`${int(tot.deals_won)} vendas`}
                    sub={`CAC: ${tot.cac_cents ? money(tot.cac_cents) : (tot.deals_won ? money(Math.round(tot.spend_cents / tot.deals_won)) : '–')}${tot.effective_revenue_cents > 0 ? ` · ${money(tot.effective_revenue_cents)}` : ''}`}
                  />
                </>
              ) : opView === 'sales' ? (
                <>
                  <Stat
                    label="Vendas (Meta × CRM)"
                    value={`${int(tot.platform_leads)} na Meta`}
                    sub={`${int(tot.deals_won)} no CRM · CPA Meta: ${tot.platform_leads ? money(Math.round(tot.spend_cents / tot.platform_leads)) : '–'}`}
                  />
                  <Stat
                    label="Ticket Médio"
                    value={tot.deals_won > 0 && tot.effective_revenue_cents > 0 ? money(Math.round(tot.effective_revenue_cents / tot.deals_won)) : '–'}
                    sub={tot.deals_won > 0 ? `Baseado em ${tot.deals_won} vendas no CRM` : 'Aguardando checkout/CRM'}
                  />
                  <Stat
                    label="Receita Atribuída"
                    value={tot.effective_revenue_cents > 0 ? money(tot.effective_revenue_cents) : 'Sem receita no CRM'}
                    sub={tot.roas_type === 'paid' ? 'Faturamento & Pedidos Pagos' : tot.roas_type === 'pipeline' ? 'Negócios Ganhos no CRM' : 'Aguardando webhook do checkout'}
                  />
                  <Stat
                    label="ROAS Real"
                    value={tot.effective_revenue_cents > 0 && tot.roas ? `${tot.roas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}×` : 'Sem dados de receita'}
                    sub={tot.roas_type === 'paid' ? 'Receita Paga ÷ Investimento' : tot.roas_type === 'pipeline' ? 'Valor Ganho no CRM ÷ Investimento' : 'Aguardando checkout ou CRM'}
                  />
                </>
              ) : (
                <>
                  <Stat
                    label="Tráfego & Eficiência"
                    value={`${int(tot.clicks)} cliques`}
                    sub={`CTR: ${pct(tot.ctr ?? (tot.impressions ? (tot.clicks / tot.impressions) * 100 : null))} · CPC: ${tot.cpc_cents ? money(tot.cpc_cents) : (tot.clicks ? money(Math.round(tot.spend_cents / tot.clicks)) : '–')}`}
                  />
                  <Stat
                    label={opView === 'traffic' ? 'Cliques na Meta' : 'Resultados da Meta'}
                    value={opView === 'traffic' ? `${int(tot.clicks)} cliques` : `${int(tot.platform_leads)} leads`}
                    sub={`${int(tot.crm_leads)} validados no CRM · ${int(tot.clicks)} cliques`}
                  />
                  <Stat
                    label={costHeader(opView)}
                    value={tot?.platform_leads ? money(Math.round(tot.spend_cents / tot.platform_leads)) : (tot?.cpl_cents ? money(tot.cpl_cents) : '–')}
                    sub="Investimento ÷ Resultados da Meta"
                  />
                  <Stat
                    label="Receita & ROAS"
                    value={tot.effective_revenue_cents > 0 && tot.roas ? `${tot.roas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}×` : 'Sem dados de receita'}
                    sub={tot.effective_revenue_cents > 0 ? `Receita: ${money(tot.effective_revenue_cents)}` : 'Aguardando checkout/vendas no CRM'}
                  />
                </>
              )}
            </SortableGrid>
          )}

          {/* Alertas Proativos do Jarvis: Responde "Onde eu mexo hoje?" e diagnósticos */}
          {tot && data.campaigns.length > 0 && (
            <JarvisAdAlerts
              campaigns={rawCampaigns}
              totals={tot}
              onOpenBudget={(r) => setDialog({ kind: 'budget', row: r })}
              onOpenFunnel={(r) => setDialog({ kind: 'funnel', row: r })}
              onOpenUtmDiagnostic={(r) => setDialog({ kind: 'funnel', row: r || topCampaign || rawCampaigns[0] })}
            />
          )}

          {data && anyConnected && data.campaigns.length === 0 && (
            <Empty action={<button className="btn" onClick={() => navigate('ads/new')}>Criar primeira campanha</button>}>
              Nenhuma campanha encontrada neste período. Crie uma nova campanha ou selecione um intervalo de datas maior.
            </Empty>
          )}

          {data && data.campaigns.length > 0 && (
            <>
              {/* Controles de Visão de Operação (Pills com scroll no mobile) */}
              <div className="ads-pill-scroll" style={{ marginBottom: 10 }}>
                {OPERATION_VIEWS.map(([vKey, vLabel]) => (
                  <button
                    key={vKey}
                    className={`btn small ${opView === vKey ? '' : 'secondary'}`}
                    style={{
                      whiteSpace: 'nowrap',
                      minHeight: 36,
                      padding: '6px 14px',
                      fontWeight: opView === vKey ? 700 : 500,
                      borderRadius: 18,
                    }}
                    onClick={() => setOpView(vKey as any)}
                  >
                    {vLabel}
                  </button>
                ))}
              </div>

              {/* Barra de Filtros e Busca */}
              <div style={{ display: 'flex', gap: 10, marginBottom: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 200px' }}>
                  <Input
                    placeholder="Buscar por nome ou ID…"
                    value={search}
                    onChange={setSearch}
                  />
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    className="btn small secondary"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as any)}
                    style={{ padding: '6px 10px', borderRadius: 8, height: 38 }}
                    aria-label="Filtrar por status"
                  >
                    <option value="all">Todos ({rawCampaigns.length})</option>
                    <option value="active">Ativas ({countActive})</option>
                    <option value="paused">Pausadas ({countPaused})</option>
                    <option value="draft">Rascunhos ({countDraft})</option>
                  </select>

                  <select
                    className="btn small secondary"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as any)}
                    style={{ padding: '6px 10px', borderRadius: 8, height: 38 }}
                    aria-label="Ordenar campanhas"
                  >
                    <option value="active_first">Ativas primeiro</option>
                    <option value="spend_desc">Maior Investimento</option>
                    <option value="leads_desc">Mais Resultados</option>
                    <option value="cpl_asc">Menor CPL / CPA</option>
                    <option value="ctr_desc">Maior CTR (%)</option>
                    <option value="clicks_desc">Mais Cliques</option>
                    <option value="name_asc">Nome (A–Z)</option>
                  </select>
                </div>
              </div>

              {/* Tabela de Campanhas Desktop */}
              <div className="table-wrap ads-table-desktop" data-tour="ads-table">
                <table className="t ads-table">
                  <thead>
                    <tr>
                      <th>Campanha</th>
                      <th>Status</th>
                      <th className="num">Orçamento</th>
                      <th className="num">Gasto</th>
                      {opView === 'leads' ? (
                        <>
                          <th className="num">Leads (Meta / CRM)</th>
                          <th className="num">CPL Meta</th>
                          <th className="num">MQLs</th>
                          <th className="num">Custo / MQL</th>
                          <th className="num">Agendamentos</th>
                          <th className="num">Vendas & CAC</th>
                        </>
                      ) : opView === 'sales' ? (
                        <>
                          <th className="num">Vendas (Meta / CRM)</th>
                          <th className="num">CPA Meta / CAC</th>
                          <th className="num">Ticket Médio</th>
                          <th className="num">Receita Atribuída</th>
                          <th className="num">ROAS Real</th>
                        </>
                      ) : (
                        <>
                          <th className="num">Impressões</th>
                          <th className="num">CPM</th>
                          <th className="num">Cliques</th>
                          <th className="num">CTR</th>
                          <th className="num">CPC</th>
                          <th className="num">{resultHeader(opView)}</th>
                          <th className="num">{costHeader(opView)}</th>
                        </>
                      )}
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
                              <strong
                                style={{ cursor: 'pointer', textDecoration: 'underline decoration-transparent hover:decoration-current' }}
                                onClick={() => setDialog({ kind: 'funnel', row: r })}
                                title="Clique para visualizar o funil completo"
                              >
                                {r.name}
                              </strong>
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
                          {opView === 'leads' ? (
                            <>
                              <td className="num">
                                {m ? (
                                  <div>
                                    <strong style={{ fontSize: 13, color: m.platform_leads > 0 ? 'var(--text, #0f172a)' : 'inherit' }}>
                                      {m.platform_leads} leads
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
                                {m?.platform_leads ? <strong>{money(Math.round(m.spend_cents / m.platform_leads), m.currency)}</strong> : '–'}
                              </td>
                              <td className="num">
                                <strong>{m?.mqls ?? 0}</strong>
                              </td>
                              <td className="num">
                                {m?.cost_per_mql_cents ? money(m.cost_per_mql_cents, m.currency) : (m?.mqls ? money(Math.round(m.spend_cents / m.mqls), m.currency) : '–')}
                              </td>
                              <td className="num">
                                <div>
                                  <strong>{m?.appointments ?? 0}</strong>
                                  {m?.cost_per_appointment_cents ? (
                                    <span className="muted small" style={{ display: 'block', fontSize: 11 }}>
                                      {money(m.cost_per_appointment_cents, m.currency)}
                                    </span>
                                  ) : null}
                                </div>
                              </td>
                              <td className="num">
                                <div>
                                  <strong>{m?.deals_won ?? 0} vendas</strong>
                                  <span className="muted small" style={{ display: 'block', fontSize: 11 }}>
                                    {m?.cac_cents ? `CAC: ${money(m.cac_cents, m.currency)}` : (m?.deals_won ? `CAC: ${money(Math.round(m.spend_cents / m.deals_won), m.currency)}` : 'CAC: –')}
                                  </span>
                                </div>
                              </td>
                            </>
                          ) : opView === 'sales' ? (
                            <>
                              <td className="num">
                                {m ? (
                                  <div>
                                    <strong style={{ fontSize: 13, color: (m.platform_leads || 0) > 0 ? 'var(--text, #0f172a)' : 'inherit' }}>
                                      {m.platform_leads || 0} {(m.platform_leads || 0) === 1 ? 'compra na Meta' : 'compras na Meta'}
                                    </strong>
                                    <span className="muted small" style={{ display: 'block', fontSize: 11, marginTop: 1 }}>
                                      {(m.deals_won || 0) > 0 ? (
                                        <span style={{ color: '#16a34a' }}>✓ {m.deals_won} no CRM</span>
                                      ) : (
                                        <span style={{ color: '#94a3b8' }}>0 no CRM</span>
                                      )}
                                    </span>
                                  </div>
                                ) : '–'}
                              </td>
                              <td className="num">
                                {m ? (
                                  <div>
                                    {(m.platform_leads || 0) > 0 ? (
                                      <strong>{money(Math.round(m.spend_cents / m.platform_leads), m.currency)}</strong>
                                    ) : (
                                      '–'
                                    )}
                                    <span className="muted small" style={{ display: 'block', fontSize: 11, marginTop: 1 }}>
                                      {(m.deals_won || 0) > 0 ? (
                                        <span style={{ color: '#16a34a' }}>CAC: {money(Math.round(m.spend_cents / (m.deals_won ?? 1)), m.currency)}</span>
                                      ) : (
                                        <span>CPA Meta</span>
                                      )}
                                    </span>
                                  </div>
                                ) : '–'}
                              </td>
                              <td className="num">
                                {m && (m.deals_won || 0) > 0 && (m.effective_revenue_cents || 0) > 0
                                  ? money(Math.round(m.effective_revenue_cents! / m.deals_won!), m.currency)
                                  : '–'}
                              </td>
                              <td className="num">
                                {m && (m.effective_revenue_cents || 0) > 0 ? (
                                  <div>
                                    <strong style={{ color: '#16a34a' }}>{money(m.effective_revenue_cents!, m.currency)}</strong>
                                    <span className="muted small" style={{ display: 'block', fontSize: 10 }}>
                                      {m.roas_type === 'paid' ? 'Faturamento' : 'Pipeline'}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="muted">–</span>
                                )}
                              </td>
                              <td className="num">
                                {m && (m.effective_revenue_cents || 0) > 0 && m.roas ? (
                                  <strong style={{ color: m.roas >= 2 ? '#16a34a' : 'inherit' }}>
                                    {m.roas.toFixed(2)}×
                                  </strong>
                                ) : (
                                  <span className="muted small">Sem dados</span>
                                )}
                              </td>
                            </>
                          ) : (
                            <>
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
                            </>
                          )}
                          <td className="ads-actions">
                            <button className="btn small" onClick={() => setDialog({ kind: 'funnel', row: r })} title="Ver funil de conversão">
                              Funil
                            </button>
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

              {/* Lista de Campanhas Mobile (ceorkm/mobile-app-ui-design) */}
              <div className="ads-cards-mobile" data-tour="ads-cards-mobile">
                {filteredCampaigns.map((r) => {
                  const draft = r.status === 'draft' || r.status === 'error' || r.status === 'publishing';
                  const m = r.metrics;
                  const cpl = m?.cpl_cents != null
                    ? money(m.cpl_cents, m.currency)
                    : (m?.platform_leads ? `${money(Math.round(m.spend_cents / m.platform_leads), m.currency)}*` : '–');
                  const budget = r.budget_cents ? `${money(r.budget_cents, r.currency)}${r.budget_type === 'lifetime' ? ' total' : ' / dia'}` : '–';
                  const isActive = r.status === 'active';

                  return (
                    <div key={`m-${r.key}`} className={`ad-mobile-card ${isActive ? 'is-active' : ''}`}>
                      {/* Header: Badges & Quick Action */}
                      <div className="ad-mobile-header">
                        <div className="ad-mobile-badges">
                          <PlatformBadge platform={r.platform} />
                          <StatusBadge status={r.status} />
                        </div>
                        <div>
                          {!draft && r.status !== 'ended' && (
                            isActive ? (
                              <button
                                type="button"
                                className="btn small secondary"
                                style={{ minHeight: 36, padding: '4px 12px', fontSize: 12, fontWeight: 600 }}
                                onClick={() => run(() => api.post(`/api/ads/campaigns/${encodeURIComponent(ref(r))}/status`, { status: 'paused' }), 'Campanha pausada')}
                              >
                                Pausar
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn small"
                                style={{ minHeight: 36, padding: '4px 12px', fontSize: 12, fontWeight: 700 }}
                                onClick={() => setDialog({ kind: 'activate', row: r })}
                              >
                                Ativar
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {/* Campaign Title & Meta */}
                      <div>
                        <div
                          className="ad-mobile-title"
                          onClick={() => setDialog({ kind: 'funnel', row: r })}
                          title="Ver métricas e funil completo"
                        >
                          {r.name}
                        </div>
                        <div className="ad-mobile-meta">
                          {r.remote_id && <span>ID: {r.remote_id}</span>}
                          {r.goal && <span>· {GOAL_LABELS[r.goal] ?? r.goal}</span>}
                          {!r.managed && r.status !== 'ended' && <span>· Meta Ads</span>}
                        </div>
                        {r.last_error && <div className="small" style={{ color: 'var(--red)', marginTop: 4 }}>{r.last_error}</div>}
                      </div>

                      {/* 2x2 Metric Grid */}
                      <div className="ad-mobile-grid">
                        <div className="ad-mobile-tile">
                          <span className="label">Gasto</span>
                          <span className="val">{m ? money(m.spend_cents, m.currency) : '–'}</span>
                          <span className="sub">{m?.impressions ? `${int(m.impressions)} impr.` : 'Período'}</span>
                        </div>

                        <div className="ad-mobile-tile">
                          <span className="label">Orçamento</span>
                          <span className="val">{budget}</span>
                          <span className="sub">{r.budget_type === 'lifetime' ? 'Vitalício' : 'Diário'}</span>
                        </div>

                        <div className="ad-mobile-tile">
                          <span className="label">
                            {opView === 'sales' ? 'Vendas Meta' : opView === 'traffic' ? 'Cliques' : 'Leads Meta'}
                          </span>
                          <span className="val" style={{ color: (m?.platform_leads || 0) > 0 ? '#16a34a' : 'inherit' }}>
                            {opView === 'traffic'
                              ? `${m?.clicks ? int(m.clicks) : 0}`
                              : `${m?.platform_leads ?? 0} ${resultLabel(r)}`}
                          </span>
                          <span className="sub">
                            {opView === 'traffic'
                              ? `CTR: ${pct(m?.ctr)}`
                              : (m?.crm_leads || 0) > 0
                                ? `✓ ${m?.crm_leads} no CRM`
                                : (m?.deals_won || 0) > 0
                                  ? `✓ ${m?.deals_won} no CRM`
                                  : '0 no CRM'}
                          </span>
                        </div>

                        <div className="ad-mobile-tile">
                          <span className="label">
                            {opView === 'sales' ? 'CPA Meta' : opView === 'traffic' ? 'CPC' : 'CPL Meta'}
                          </span>
                          <span className="val">
                            {opView === 'traffic'
                              ? (m?.cpc_cents ? money(m.cpc_cents, m.currency) : (m?.spend_cents && m?.clicks ? money(Math.round(m.spend_cents / m.clicks), m.currency) : '–'))
                              : (m?.platform_leads ? money(Math.round(m.spend_cents / m.platform_leads), m.currency) : cpl)}
                          </span>
                          <span className="sub">
                            {opView === 'sales' && (m?.deals_won || 0) > 0
                              ? `CAC: ${money(Math.round(m!.spend_cents / m!.deals_won!), m?.currency)}`
                              : 'Custo por conversão'}
                          </span>
                        </div>
                      </div>

                      {/* Extra Row for Sales View if Revenue/ROAS exists */}
                      {opView === 'sales' && (
                        <div className="ad-mobile-grid" style={{ marginTop: -2 }}>
                          <div className="ad-mobile-tile">
                            <span className="label">Receita Atribuída</span>
                            <span className="val" style={{ color: (m?.effective_revenue_cents || 0) > 0 ? '#16a34a' : 'inherit' }}>
                              {(m?.effective_revenue_cents || 0) > 0 ? money(m!.effective_revenue_cents!, m?.currency) : '–'}
                            </span>
                            <span className="sub">{m?.roas_type === 'paid' ? 'Checkout Pago' : 'CRM Pipeline'}</span>
                          </div>

                          <div className="ad-mobile-tile">
                            <span className="label">ROAS Real</span>
                            <span className="val" style={{ color: (m?.roas || 0) >= 2 ? '#16a34a' : 'inherit' }}>
                              {(m?.roas || 0) > 0 ? `${m!.roas!.toFixed(2)}×` : 'Sem vendas'}
                            </span>
                            <span className="sub">Retorno s/ Gasto</span>
                          </div>
                        </div>
                      )}

                      {/* Thumb-Zone Action Bar (height 44px) */}
                      <div className="ad-mobile-actions">
                        {draft ? (
                          <>
                            <button className="btn secondary" onClick={() => navigate(`ads/edit/${r.id}`)}>
                              {r.status === 'error' ? 'Corrigir' : 'Continuar Edição'}
                            </button>
                            <button
                              className="btn ghost"
                              style={{ color: '#ef4444' }}
                              onClick={() => confirmAsk(`Excluir rascunho “${r.name}”?`) && run(() => api.del(`/api/ads/campaigns/${r.id}`), 'Excluído')}
                            >
                              Excluir
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn secondary"
                              onClick={() => setDialog({ kind: 'budget', row: r })}
                            >
                              💵 Orçamento
                            </button>
                            <button
                              type="button"
                              className="btn"
                              onClick={() => setDialog({ kind: 'funnel', row: r })}
                            >
                              📊 Ver Funil
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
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

      {dialog?.kind === 'funnel' && dialog.row && (
        <FunnelDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
        />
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

function FunnelDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const m = row.metrics;
  const spend = m?.spend_cents || 0;
  const impressions = m?.impressions || 0;
  const clicks = m?.clicks || 0;
  const platformLeads = m?.platform_leads || 0;
  const crmLeads = m?.crm_leads || 0;
  const mqls = m?.mqls || 0;
  const appointments = m?.appointments || 0;
  const dealsWon = m?.deals_won || 0;
  const revenue = m?.revenue_cents || 0;

  // Conversion rates
  const ctr = impressions > 0 ? (clicks / impressions) * 100 : null;
  const leadConvRate = clicks > 0 ? (platformLeads / clicks) * 100 : null;
  const mqlRate = crmLeads > 0 ? (mqls / crmLeads) * 100 : null;
  const appointmentRate = mqls > 0 ? (appointments / mqls) * 100 : null;
  const winRate = appointments > 0 ? (dealsWon / appointments) * 100 : null;

  const [copied, setCopied] = useState(false);
  const utmUrl = `https://seusite.com.br/?utm_source=${row.platform}&utm_medium=paid_social&utm_campaign=${encodeURIComponent(row.name)}&utm_content={{ad.name}}`;

  const copyUrl = () => {
    navigator.clipboard?.writeText(utmUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  return (
    <AdsModal
      title={`Funil Completo — ${row.name}`}
      wide
      onClose={onClose}
      footer={<button className="btn secondary" onClick={onClose}>Fechar</button>}
    >
      {/* Funnel overview banner */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', padding: '12px 16px', background: 'var(--bg-subtle, #f8fafc)', borderRadius: 8 }}>
        <PlatformBadge platform={row.platform} />
        <StatusBadge status={row.status} />
        {row.budget_cents && <span className="small">Orçamento: <strong>{money(row.budget_cents, row.currency)}{row.budget_type === 'lifetime' ? ' total' : '/dia'}</strong></span>}
        <span className="small">Gasto no período: <strong>{money(spend, row.currency)}</strong></span>
        {row.goal && <span className="small muted">Objetivo: <strong>{GOAL_LABELS[row.goal] ?? row.goal}</strong></span>}
      </div>

      {/* Visual Funnel Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* Step 1: Topo - Impressões & Cliques */}
        <div style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 8, padding: '12px 16px', background: '#fff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <span style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>1. Alcance & Tráfego</span>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{int(impressions)} impressões · {int(clicks)} cliques</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 600, color: '#2563eb' }}>CTR: {pct(ctr)}</div>
              <div className="small muted">CPC: {m?.cpc_cents ? money(m.cpc_cents) : (clicks ? money(Math.round(spend / clicks)) : '–')} · CPM: {m?.cpm_cents ? money(m.cpm_cents) : (impressions ? money(Math.round((spend / impressions) * 1000)) : '–')}</div>
            </div>
          </div>
        </div>

        {/* Arrow */}
        <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, margin: '-4px 0' }}>↓ {leadConvRate ? `Conversão de link em lead: ${pct(leadConvRate)}` : ''}</div>

        {/* Step 2: Leads - Meta × CRM */}
        <div style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 8, padding: '12px 16px', background: '#fff', borderLeft: '4px solid #2563eb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <span style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>2. Captação de Leads (Meta × CRM)</span>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2, display: 'flex', alignItems: 'center', gap: 12 }}>
                <span>{int(platformLeads)} na Meta</span>
                <span className="muted">→</span>
                <span style={{ color: crmLeads > 0 ? '#16a34a' : '#64748b' }}>{int(crmLeads)} no CRM</span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 600 }}>CPL Meta: {platformLeads ? money(Math.round(spend / platformLeads)) : '–'}</div>
              <div className="small muted">CPL CRM: {crmLeads ? money(Math.round(spend / crmLeads)) : '–'}</div>
            </div>
          </div>
        </div>

        {/* Arrow */}
        <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, margin: '-4px 0' }}>↓ {mqlRate ? `Qualificação: ${pct(mqlRate)}` : 'Avanço para oportunidade'}</div>

        {/* Step 3: Qualificação MQL */}
        <div style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 8, padding: '12px 16px', background: '#fff', borderLeft: '4px solid #8b5cf6' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <span style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>3. Qualificação Comercial (MQL)</span>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{int(mqls)} oportunidades criadas no pipeline</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 600, color: '#7c3aed' }}>Custo por MQL: {mqls ? money(Math.round(spend / mqls)) : '–'}</div>
              <div className="small muted">Taxa Lead → MQL: {mqlRate ? pct(mqlRate) : '–'}</div>
            </div>
          </div>
        </div>

        {/* Arrow */}
        <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, margin: '-4px 0' }}>↓ {appointmentRate ? `Taxa de agendamento: ${pct(appointmentRate)}` : 'Avanço para agendamento'}</div>

        {/* Step 4: Agendamentos */}
        <div style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 8, padding: '12px 16px', background: '#fff', borderLeft: '4px solid #f59e0b' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <span style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>4. Reuniões & Agendamentos</span>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{int(appointments)} reuniões agendadas no calendário</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 600, color: '#d97706' }}>Custo por Agendamento: {appointments ? money(Math.round(spend / appointments)) : '–'}</div>
              <div className="small muted">Taxa MQL → Reunião: {appointmentRate ? pct(appointmentRate) : '–'}</div>
            </div>
          </div>
        </div>

        {/* Arrow */}
        <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, margin: '-4px 0' }}>↓ {winRate ? `Taxa de fechamento: ${pct(winRate)}` : 'Conversão em venda'}</div>

        {/* Step 5: Fechamento de Vendas */}
        <div style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 8, padding: '12px 16px', background: '#fff', borderLeft: '4px solid #10b981' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <span style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>5. Fechamento Comercial (Vendas Ganhas)</span>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{int(dealsWon)} clientes conquistados {revenue > 0 ? `· ${money(revenue)} em receita` : ''}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 600, color: '#059669' }}>CAC: {dealsWon ? money(Math.round(spend / dealsWon)) : '–'}</div>
              <div className="small muted">ROAS: {revenue > 0 && spend > 0 ? `${(revenue / spend).toFixed(2)}×` : 'Sem receita'}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Diagnóstico Meta × CRM e Guia de UTM */}
      <div style={{ marginTop: 20, padding: '16px 20px', borderRadius: 8, background: crmLeads > 0 ? 'rgba(34, 197, 94, 0.08)' : 'rgba(245, 158, 11, 0.08)', border: crmLeads > 0 ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid rgba(245, 158, 11, 0.3)' }}>
        <div style={{ fontWeight: 600, fontSize: 14, color: crmLeads > 0 ? '#166534' : '#92400e', marginBottom: 6 }}>
          {crmLeads > 0 ? '✓ Atribuição Mídia → CRM Ativa' : '⚠️ Diagnóstico de Vínculo: Meta × CRM'}
        </div>
        <p className="small" style={{ margin: 0, color: crmLeads > 0 ? '#15803d' : '#78350f', lineHeight: 1.5 }}>
          {crmLeads > 0
            ? `${crmLeads} contatos foram conciliados e atribuídos a esta campanha no CRM. O avanço pelas etapas do pipeline e agendamentos está sendo acompanhado em tempo real.`
            : `A Meta computou ${int(platformLeads)} conversões, mas nenhum contato foi criado no CRM com a UTM desta campanha. Como estas campanhas direcionam tráfego para páginas externas ou WhatsApp, os contatos precisam carregar a UTM da campanha para que o funil seja fechado automaticamente.`}
        </p>

        {!crmLeads && (
          <div style={{ marginTop: 12, background: '#fff', border: '1px solid var(--border, #e2e8f0)', borderRadius: 6, padding: '10px 14px' }}>
            <div className="small muted" style={{ marginBottom: 4 }}>URL parametrizada sugerida para os anúncios desta campanha:</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <code style={{ fontSize: 12, wordBreak: 'break-all', flex: 1, background: '#f1f5f9', padding: '4px 8px', borderRadius: 4 }}>
                {utmUrl}
              </code>
              <button className="btn small secondary" onClick={copyUrl}>
                {copied ? 'Copiado!' : 'Copiar URL'}
              </button>
            </div>
          </div>
        )}
      </div>
    </AdsModal>
  );
}
