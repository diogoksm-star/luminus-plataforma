import { useEffect, useState } from 'react';
import { api, dt } from '../api';
import { Icon } from '../icons';
import { Badge, Check, Empty, Field, Input, Link, Select, Spinner, TagInput, Textarea, act, confirmAsk, useLoad } from '../ui';
import { AdsModal, PlatformBadge, type Platform } from './AdsKit';
import { MoreFields } from '../areas/fields';
import { GoogleLeadsCard } from './GoogleLeads';

/** Zielgruppen (customer lists from smart lists, lookalikes) and Lead-Formulare (instant forms, lead import). */

// --- audiences ---------------------------------------------------------------------------------------------------

export function AdsAudiences() {
  const { data, loading, reload } = useLoad(() => api.get<any[]>('/api/ads/audiences'), []);
  const [modal, setModal] = useState<null | { kind: 'new' } | { kind: 'sync' | 'lookalike'; a: any }>(null);
  return (
    <>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>Zielgruppen aus Smart Lists</h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Deine Kontakte als Kundenliste bei Meta (Custom Audience) oder Google (Customer Match) – übertragen werden nur SHA-256-Hashes. Daraus lassen sich bei Meta Lookalikes machen.
            </p>
          </div>
          <button className="btn" data-tour="ads-audience-new" onClick={() => setModal({ kind: 'new' })}>
            + Zielgruppe
          </button>
        </div>
      </div>
      {loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Empty>Noch keine Zielgruppen. Lege eine Smart List an (Kontakte) und mach daraus eine Zielgruppe.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Zielgruppe</th>
                <th>Quelle</th>
                <th>Status</th>
                <th className="num">Übertragen</th>
                <th>Zuletzt</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}>
                  <td>
                    <PlatformBadge platform={a.platform} /> <strong>{a.name}</strong>
                    {a.kind === 'lookalike' && <span className="muted small"> · Lookalike {a.country} {a.ratio ? `${Math.round(a.ratio * 100)} %` : ''}</span>}
                  </td>
                  <td className="muted">{a.kind === 'lookalike' ? 'aus einer Zielgruppe' : a.smart_list_name ? `Smart List „${a.smart_list_name}“` : '–'}</td>
                  <td>
                    <Badge tone={a.status === 'ready' ? 'green' : a.status === 'error' ? 'red' : 'gray'}>{a.status === 'ready' ? 'bereit' : a.status === 'error' ? 'Fehler' : 'läuft'}</Badge>
                    {a.last_error && <div className="small" style={{ color: 'var(--red)' }}>{a.last_error}</div>}
                  </td>
                  <td className="num">{a.kind === 'lookalike' ? '–' : `${a.sent}${a.skipped ? ` (${a.skipped} ausgelassen)` : ''}`}</td>
                  <td className="muted">{dt(a.last_sync_at)}</td>
                  <td className="ads-actions">
                    {a.kind === 'customer_list' && a.smart_list_id && (
                      <button className="btn small secondary" onClick={() => setModal({ kind: 'sync', a })}>
                        Aktualisieren
                      </button>
                    )}
                    {a.platform === 'meta' && a.kind === 'customer_list' && a.status === 'ready' && (
                      <button className="btn small secondary" onClick={() => setModal({ kind: 'lookalike', a })}>
                        Lookalike
                      </button>
                    )}
                    <button className="btn small ghost" onClick={async () => confirmAsk(`Zielgruppe „${a.name}“ löschen${a.platform_id ? ' (auch bei der Plattform)' : ''}?`) && (await act(() => api.del(`/api/ads/audiences/${a.id}`), 'Gelöscht'), reload())}>
                      Löschen
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        Meta braucht mindestens 100 passende Personen, Google je nach Liste 1.000 und mehr, bevor eine Liste ausgespielt wird. Neue Listen füllen sich bei Google innerhalb von bis zu 48 Stunden. Abgemeldete Kontakte („Nicht stören“) werden nie übertragen.
      </p>
      {modal?.kind === 'new' && <AudienceModal onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
      {modal?.kind === 'sync' && <AudienceModal sync={modal.a} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
      {modal?.kind === 'lookalike' && <LookalikeModal a={modal.a} onClose={() => setModal(null)} onDone={() => (setModal(null), reload())} />}
    </>
  );
}

const CONSENT = 'Ich bestätige: Die Kontakte dieser Liste haben der Nutzung ihrer Daten für Werbung zugestimmt. Es werden nur SHA-256-Hashes von E-Mail, Telefon und Name übertragen.';

function AudienceModal({ sync, onClose, onDone }: { sync?: any; onClose: () => void; onDone: () => void }) {
  const lists = useLoad(() => api.get<any[]>('/api/smart-lists').catch(() => []), []);
  const conns = useLoad(() => api.get<any>('/api/ads/overview').catch(() => null), []);
  const [platform, setPlatform] = useState<Platform>(sync?.platform ?? 'meta');
  const [name, setName] = useState('');
  const [list, setList] = useState(sync?.smart_list_id ?? '');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  useEffect(() => {
    if (!list) return setPreview(null);
    api.get(`/api/ads/audiences/preview?platform=${platform}&smart_list_id=${list}`).then(setPreview).catch(() => setPreview(null));
  }, [list, platform]);
  const go = async () => {
    setBusy(true);
    const r = await act(() => (sync ? api.post(`/api/ads/audiences/${sync.id}/sync`, { consent }) : api.post('/api/ads/audiences', { platform, name, smart_list_id: list, consent })), sync ? 'Aktualisiert' : 'Zielgruppe angelegt');
    setBusy(false);
    if (r) onDone();
  };
  return (
    <AdsModal
      title={sync ? `Zielgruppe „${sync.name}“ aktualisieren` : 'Zielgruppe aus Smart List'}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Abbrechen
          </button>
          <button className="btn" disabled={busy || !consent || !list || (!sync && !name.trim()) || !preview?.usable} onClick={go}>
            {busy ? 'Überträgt …' : sync ? 'Jetzt übertragen' : 'Anlegen und übertragen'}
          </button>
        </>
      }
    >
      {!sync && (
        <>
          <Field label="Plattform">
            <Select value={platform} onChange={(v) => setPlatform(v as Platform)} options={[['meta', `Meta${conns.data && !conns.data.connected.meta ? ' (nicht verbunden)' : ''}`], ['google', `Google Ads${conns.data && !conns.data.connected.google ? ' (nicht verbunden)' : ''}`]]} />
          </Field>
          <Field label="Name">
            <Input value={name} onChange={setName} placeholder="z. B. Bestandskunden" />
          </Field>
        </>
      )}
      <Field label="Smart List" hint="Die Kontakte, die die Smart List gerade enthält">
        <Select value={list} onChange={setList} placeholder="– wählen –" options={(lists.data ?? []).map((l) => [l.id, l.name] as [string, string])} />
      </Field>
      {preview && (
        <p className="small">
          <strong>{preview.usable}</strong> von {preview.total} Kontakten werden übertragen
          {preview.skipped.opted_out > 0 && ` · ${preview.skipped.opted_out} abgemeldet`}
          {preview.skipped.no_identifier > 0 && ` · ${preview.skipped.no_identifier} ohne E-Mail/Telefon`}.
        </p>
      )}
      <Check checked={consent} onChange={setConsent} label={CONSENT} />
    </AdsModal>
  );
}

function LookalikeModal({ a, onClose, onDone }: { a: any; onClose: () => void; onDone: () => void }) {
  const [country, setCountry] = useState('DE');
  const [ratio, setRatio] = useState('1');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await act(() => api.post(`/api/ads/audiences/${a.id}/lookalike`, { country, ratio: Number(ratio) / 100 }), 'Lookalike angelegt – Meta baut ihn in bis zu 24 Stunden');
    setBusy(false);
    if (r) onDone();
  };
  return (
    <AdsModal
      title="Lookalike erstellen"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Abbrechen
          </button>
          <button className="btn" disabled={busy || country.length !== 2} onClick={go}>
            Lookalike anlegen
          </button>
        </>
      }
    >
      <p>
        Meta sucht Menschen, die den Kontakten in <strong>„{a.name}“</strong> ähneln.
      </p>
      <div className="grid2">
        <Field label="Land" hint="Zweistelliger Code, z. B. DE">
          <Input value={country} onChange={(v) => setCountry(v.toUpperCase().slice(0, 2))} />
        </Field>
        <Field label="Größe" hint="1 % = die ähnlichsten, 20 % = breiter">
          <Select value={ratio} onChange={setRatio} options={['1', '2', '3', '5', '10', '15', '20'].map((v) => [v, `${v} %`] as [string, string])} />
        </Field>
      </div>
    </AdsModal>
  );
}

// --- leads ------------------------------------------------------------------------------------------------------------

const QUESTION_LABEL: Record<string, string> = { FULL_NAME: 'Nome completo', FIRST_NAME: 'Primeiro nome', LAST_NAME: 'Sobrenome', EMAIL: 'E-mail', PHONE: 'Telefone', CITY: 'Cidade', ZIP: 'CEP', STREET_ADDRESS: 'Endereço', COMPANY_NAME: 'Empresa', JOB_TITLE: 'Cargo', STATE: 'Estado', COUNTRY: 'País', DOB: 'Data de nascimento', GENDER: 'Gênero' };
const STANDARD: [string, string][] = [['FULL_NAME', 'Nome completo'], ['EMAIL', 'E-mail'], ['PHONE', 'Telefone'], ['CITY', 'Cidade'], ['ZIP', 'CEP'], ['COMPANY_NAME', 'Empresa']];

export function LeadFormModal({ onClose, onCreated }: { onClose: () => void; onCreated: (f: any) => void }) {
  const [f, setF] = useState({ name: '', headline: '', description: '', privacy_url: '', thank_title: 'Danke!', thank_body: 'Wir melden uns bei dir.', thank_url: '' });
  const [std, setStd] = useState<string[]>(['FULL_NAME', 'EMAIL', 'PHONE']);
  const [custom, setCustom] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const go = async () => {
    setBusy(true);
    const r = await act(
      () =>
        api.post('/api/ads/leadforms', {
          name: f.name,
          headline: f.headline,
          description: f.description,
          questions: [...std, ...custom.filter(Boolean).map((label) => ({ type: 'CUSTOM', label }))],
          privacy_url: f.privacy_url,
          thank_you: { title: f.thank_title, body: f.thank_body, url: f.thank_url },
        }),
      'Sofortformular bei Meta angelegt',
    );
    setBusy(false);
    if (r) onCreated(r);
  };
  return (
    <AdsModal
      title="Neues Sofortformular"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Abbrechen
          </button>
          <button className="btn" disabled={busy || !f.name.trim() || !f.privacy_url.trim() || !std.length} onClick={go}>
            {busy ? 'Legt an …' : 'Bei Meta anlegen'}
          </button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Name des Formulars" hint="Nur intern sichtbar">
          <Input value={f.name} onChange={(v) => set('name', v)} placeholder="Probestunde Herbst" />
        </Field>
        <Field label="Link zur Datenschutzerklärung (nötig)" hint="Beginnt mit https://">
          <Input value={f.privacy_url} onChange={(v) => set('privacy_url', v)} placeholder="https://" />
        </Field>
      </div>
      <h3>Fragen</h3>
      <div className="ads-langs">
        {STANDARD.map(([k, label]) => (
          <Check key={k} checked={std.includes(k)} onChange={(v) => setStd(v ? [...std, k] : std.filter((x) => x !== k))} label={label} />
        ))}
      </div>
      {/* Einfach-Modus: headline, short text, own questions and the thank-you page (good defaults) behind one toggle */}
      <MoreFields id="ads-leadform" values={[f.headline, f.description, custom, f.thank_title !== 'Danke!', f.thank_body !== 'Wir melden uns bei dir.', f.thank_url]}>
        <div className="grid2">
          <Field label="Überschrift (optional)">
            <Input value={f.headline} onChange={(v) => set('headline', v)} maxLength={60} />
          </Field>
          <Field label="Kurztext (optional)">
            <Input value={f.description} onChange={(v) => set('description', v)} />
          </Field>
        </div>
        <Field label="Eigene Fragen" hint="Antworten landen als eigenes Feld am Kontakt und in der Notiz">
          <TagInput value={custom} onChange={setCustom} placeholder="Frage + Enter, z. B. Welche Erfahrung hast du?" />
        </Field>
        <h3>Danke-Seite</h3>
        <div className="grid2">
          <Field label="Titel">
            <Input value={f.thank_title} onChange={(v) => set('thank_title', v)} maxLength={60} />
          </Field>
          <Field label="Link (optional)">
            <Input value={f.thank_url} onChange={(v) => set('thank_url', v)} placeholder="https://" />
          </Field>
        </div>
        <Field label="Text">
          <Textarea rows={2} value={f.thank_body} onChange={(v) => set('thank_body', v)} />
        </Field>
      </MoreFields>
    </AdsModal>
  );
}

export function AdsLeads() {
  const status = useLoad(() => api.get<any>('/api/ads/leads/status').catch(() => null), []);
  const forms = useLoad(() => api.get<any[]>('/api/ads/leadforms').catch(() => []), []);
  const leads = useLoad(() => api.get<any[]>('/api/ads/leads').catch(() => []), []);
  const [newForm, setNewForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tags, setTags] = useState<string[] | null>(null);
  const s = status.data;
  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    const r = await act(fn, ok);
    setBusy(false);
    status.reload();
    leads.reload();
    return r;
  };
  if (status.loading && !s) return <Spinner />;
  return (
    <>
      <div className="card" data-tour="ads-leads-enable">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0 }}>Leads aus Meta-Lead-Anzeigen</h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Jede Antwort wird zum Kontakt (mit Tags, Antworten als Notiz, Kampagne als Quelle) und startet Automationen mit dem Auslöser „Neuer Lead aus Anzeige“.
            </p>
          </div>
          {s?.enabled ? <Badge tone="green">Import an</Badge> : <Badge>Import aus</Badge>}
        </div>
        {!s?.page ? (
          <p className="muted">
            Dafür braucht es eine verbundene Facebook-Seite – unter <Link to="ads/connections">Verbindungen</Link> mit der Option „Lead-Formulare“ verbinden und die Seite wählen.
          </p>
        ) : (
          <>
            <p className="small">
              Página: <strong>{s.page.name || s.page.id}</strong>
              {!s.page_token && <span style={{ color: 'var(--red)' }}> · sem acesso à página – reconecte com permissão de formulários</span>}
              {s.polled_at && <span className="muted"> · última busca {dt(s.polled_at)}</span>}
            </p>
            {!s.scope_ok && (
              <div style={{ margin: '8px 0 12px', padding: '10px 14px', background: 'var(--yellow-bg, #fef9c3)', color: '#854d0e', borderRadius: 8, fontSize: 13, border: '1px solid #fde047' }}>
                <strong>Permissão pendente na Meta:</strong> A sua conexão atual não possui a permissão de leitura de cadastros (<code>leads_retrieval</code>). No painel do Meta Developers (Login do Facebook para Empresas), adicione <code>leads_retrieval</code> na sua configuração e clique em "Reconectar" na aba Conexões.
              </div>
            )}
            <Field label="Tags für neue Leads" hint="Lösen auch „Tag hinzugefügt“-Automationen aus">
              <TagInput value={tags ?? s.tags} onChange={setTags} placeholder="Tag + Enter" />
            </Field>
            <div className="actions">
              {!s.enabled ? (
                <button className="btn" disabled={busy || !s.page_token} onClick={() => run(async () => { const r = await api.post('/api/ads/leads/enable', { tags: tags ?? s.tags }); if (r.warning) await act(() => Promise.reject(new Error(r.warning))); return r; }, 'Lead-Import ist an')}>
                  Lead-Import einschalten
                </button>
              ) : (
                <>
                  <button className="btn secondary" disabled={busy || !tags} onClick={() => run(() => api.put('/api/ads/leads/settings', { tags }), 'Gespeichert')}>
                    Tags speichern
                  </button>
                  <button className="btn secondary" disabled={busy} onClick={() => run(() => api.post('/api/ads/leads/poll', {}), 'Abgeholt')}>
                    <Icon name="refresh" /> Jetzt abholen
                  </button>
                  <button className="btn ghost" disabled={busy} onClick={() => confirmAsk('Lead-Import ausschalten?') && run(() => api.post('/api/ads/leads/disable', {}), 'Ausgeschaltet')}>
                    Ausschalten
                  </button>
                </>
              )}
            </div>
            <details className="ads-more">
              <summary>Webhook bei Meta einrichten (einmal pro Meta-App)</summary>
              <p className="small">
                Meta-App → Webhooks → Objekt <em>Page</em> → Callback-URL <code>{s.webhook_url}</code>, Verifizierungs-Token <code>{s.verify_token}</code>, Feld <code>leadgen</code> abonnieren. Ohne Webhook holt HyperLevel die Leads alle 10 Minuten ab. Details in docs/ads-manager.md.
              </p>
            </details>
          </>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Sofortformulare</h2>
          <button className="btn" disabled={!s?.page_token} onClick={() => setNewForm(true)}>
            + Formular
          </button>
        </div>
        {(forms.data ?? []).length === 0 ? (
          <p className="muted">Noch keine Formulare von HyperLevel. Lege eines an und wähle es in der Kampagne.</p>
        ) : (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="t">
              <thead>
                <tr>
                  <th>Formular</th>
                  <th>Fragen</th>
                  <th>Angelegt</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {forms.data!.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <strong>{f.name}</strong>
                    </td>
                    <td className="muted">{(f.spec?.questions ?? []).map((q: any) => (typeof q === 'string' ? QUESTION_LABEL[q] ?? q : q.label)).join(', ')}</td>
                    <td className="muted">{dt(f.created_at)}</td>
                    <td className="ads-actions">
                      <button className="btn small ghost" onClick={async () => confirmAsk(`Formular „${f.name}“ archivieren?`) && (await act(() => api.del(`/api/ads/leadforms/${f.id}`), 'Archiviert'), forms.reload())}>
                        Archivieren
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Leads importados {(leads.data ?? []).length > 0 ? `(${leads.data!.length})` : ''}</h2>
          {s?.polled_at && <span className="muted small">Última checagem: {dt(s.polled_at)}</span>}
        </div>
        {(leads.data ?? []).length === 0 ? (
          <p className="muted" style={{ marginTop: 10 }}>
            Nenhum lead importado ainda nesta conta. Quando um anúncio da Meta receber cadastros ou ao clicar em &ldquo;Buscar leads agora&rdquo;, os leads aparecerão aqui com nome, contato e campanha de origem.
          </p>
        ) : (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="t">
              <thead>
                <tr>
                  <th>Data / Hora</th>
                  <th>Contato</th>
                  <th>E-mail & Telefone</th>
                  <th>Campanha</th>
                  <th>Formulário</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {leads.data!.map((l) => (
                  <tr key={l.leadgen_id}>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{dt(l.created_at)}</td>
                    <td>
                      {l.contact_id ? (
                        <Link to={`contacts/${l.contact_id}`} style={{ fontWeight: 600 }}>
                          {[l.first_name, l.last_name].filter(Boolean).join(' ') || l.email || 'Contato'}
                        </Link>
                      ) : (
                        <span>{[l.first_name, l.last_name].filter(Boolean).join(' ') || '–'}</span>
                      )}
                    </td>
                    <td>
                      <div>{l.email || '–'}</div>
                      {l.phone && <div className="muted small">{l.phone}</div>}
                    </td>
                    <td className="muted">{l.campaign_name || '–'}</td>
                    <td className="muted">{l.form_name || l.form_id || '–'}</td>
                    <td>
                      <Badge tone={l.status === 'imported' ? 'green' : l.status === 'failed' ? 'red' : 'gray'}>
                        {l.status === 'imported' ? 'Importado' : l.status === 'failed' ? 'Falha' : 'Ignorado'}
                      </Badge>
                      {l.error && <div className="muted small" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={l.error}>{l.error}</div>}
                    </td>
                    <td className="ads-actions">
                      {l.contact_id && (
                        <Link to={`contacts/${l.contact_id}`} className="btn small ghost">
                          Ver no CRM
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {newForm && <LeadFormModal onClose={() => setNewForm(false)} onCreated={() => (setNewForm(false), forms.reload())} />}
      <GoogleLeadsCard />
    </>
  );
}
