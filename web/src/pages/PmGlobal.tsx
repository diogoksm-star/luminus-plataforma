import { useEffect, useState } from 'react';
import { api, ago } from '../api';
import { Icon } from '../icons';
import { Link, act, navigate, toast } from '../ui';
import { Pop, fmtHMS, useTick } from './PmKit';
import { can, useSession } from '../session';

/** Topbar of the app: the running timer (wherever it was started) and the planner's notifications. */

interface Running {
  id: string;
  task_id: string | null;
  task_title: string;
  project_name: string;
  started_at: string;
  location_name: string;
  other_location: boolean;
}
interface Note {
  id: string;
  kind: string;
  title: string;
  body: string;
  task_id: string | null;
  location_id?: string;
  link?: string;
  location_name?: string;
  whatsapp_url?: string;
  read_at: string | null;
  created_at: string;
}

const ICONS: Record<string, string> = { leads: 'contact', appointments: 'calendars', messages: 'chat', lead: 'contact', appointment: 'calendars', call: 'phone', call_missed: 'phone', mention: 'chat', assigned: 'contact', due: 'schedule', overdue: 'flag', comment: 'chat', status: 'ok', timer: 'wait', timesheet: 'schedule', watch: 'opened', budget: 'price', approval: 'shield' };

function Clock({ since }: { since: string }) {
  useTick(1000);
  return <span className="pm-chip-time">{fmtHMS((Date.now() - Date.parse(since)) / 1000)}</span>;
}

function TimerChip() {
  const [run, setRun] = useState<Running | null | undefined>();
  const load = () => api.get<{ running: Running | null }>('/api/pm/timer').then((r) => setRun(r.running), () => undefined);
  useEffect(() => {
    void load();
    const on = () => void load();
    window.addEventListener('pm:timer', on);
    window.addEventListener('focus', on);
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 60_000);
    return () => {
      window.removeEventListener('pm:timer', on);
      window.removeEventListener('focus', on);
      clearInterval(t);
    };
  }, []);
  if (!run)
    return (
      <Link to="time" className="btn secondary small pm-chip-idle" tour="pm-timer-chip" label="Rastreamento de tempo">
        <Icon name="schedule" size={14} /> <span>Tempo</span>
      </Link>
    );
  const title = run.task_title || run.project_name || 'Rastreamento de tempo';
  return (
    <span className="pm-chip" data-tour="pm-timer-chip" role="status" aria-label={`Timer ativo: ${title}`}>
      <i className="pm-chip-dot" aria-hidden="true" />
      <Link to={run.task_id && !run.other_location ? `pm/task/${run.task_id}` : 'time'} className="pm-chip-link">
        <Clock since={run.started_at} />
        <span className="pm-chip-title">
          {title}
          {run.other_location ? ` · ${run.location_name}` : ''}
        </span>
      </Link>
      <button
        type="button"
        className="pm-chip-stop"
        aria-label="Parar timer"
        title="Parar timer"
        onClick={async () => {
          if (await act(() => api.post('/api/pm/timer/stop', {}))) (setRun(null), window.dispatchEvent(new Event('pm:timer')));
        }}
      >
        <Icon name="end" size={15} />
      </button>
    </span>
  );
}

interface NoteMeta {
  type: 'tasks' | 'commercial' | 'other';
  label: string;
  emoji: string;
  color: string;
  bg: string;
}

function getNoteMeta(n: Note): NoteMeta {
  const t = (n.title || '').toLowerCase();
  const k = (n.kind || '').toLowerCase();

  if (k.includes('lead') || t.includes('lead') || t.includes('cadastro')) {
    return {
      type: 'commercial',
      label: 'Novo Lead',
      emoji: '🎯',
      color: '#10b981',
      bg: 'rgba(16, 185, 129, 0.14)',
    };
  }
  if (k.includes('payment') || t.includes('compra') || t.includes('venda') || t.includes('pago') || t.includes('fatura') || t.includes('r$')) {
    return {
      type: 'commercial',
      label: 'Venda / Compra',
      emoji: '💰',
      color: '#c9a227',
      bg: 'rgba(201, 162, 39, 0.16)',
    };
  }
  if (k.includes('overdue') || t.includes('atrasad') || t.includes('expirad')) {
    return {
      type: 'tasks',
      label: 'Atrasada',
      emoji: '⚠️',
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.14)',
    };
  }
  if (k.includes('due') || t.includes('vence hoje') || t.includes('hoje a vencer') || t.includes('prazo')) {
    return {
      type: 'tasks',
      label: 'Vence Hoje',
      emoji: '⏰',
      color: '#f59e0b',
      bg: 'rgba(245, 158, 11, 0.14)',
    };
  }
  if (k.includes('assigned') || t.includes('atribuíd') || t.includes('designa')) {
    return {
      type: 'tasks',
      label: 'Atribuída',
      emoji: '👤',
      color: '#3b82f6',
      bg: 'rgba(59, 130, 246, 0.14)',
    };
  }
  if (k.includes('done') || k.includes('status') || t.includes('concluíd') || t.includes('finalizad') || t.includes('aprovad')) {
    return {
      type: 'tasks',
      label: 'Concluída',
      emoji: '✅',
      color: '#10b981',
      bg: 'rgba(16, 185, 129, 0.14)',
    };
  }
  if (k.includes('approval') || t.includes('aprova')) {
    return {
      type: 'tasks',
      label: 'Aprovação',
      emoji: '🛡️',
      color: '#8b5cf6',
      bg: 'rgba(139, 92, 246, 0.14)',
    };
  }
  return {
    type: 'other',
    label: 'Notificação',
    emoji: '🔔',
    color: 'var(--brand, #C9A227)',
    bg: 'rgba(201, 162, 39, 0.12)',
  };
}

function Bell() {
  const session = useSession();
  const [data, setData] = useState<{ unread: number; items: Note[] }>({ unread: 0, items: [] });
  const [filter, setFilter] = useState<'all' | 'tasks' | 'commercial'>('all');
  const [testingScenario, setTestingScenario] = useState<string | null>(null);

  const load = () => api.get<{ unread: number; items: Note[] }>('/api/push/notifications').then(setData, () => undefined);

  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 15_000);
    const on = () => void load();
    window.addEventListener('focus', on);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', on);
    };
  }, [session.locationId]);

  const fireTest = async (scenario: string) => {
    setTestingScenario(scenario);
    try {
      const res = await api.post<any>('/api/push/test', { scenario });
      if (res?.message) {
        toast(res.message);
      } else if (res?.sent) {
        toast('✓ Alerta enviado para o celular!');
      }
      void load();
      window.dispatchEvent(new Event('pghl:badge'));
    } catch (e: any) {
      toast(e?.message || 'Erro ao enviar notificação de teste');
    } finally {
      setTestingScenario(null);
    }
  };

  const filteredItems = (data.items || []).filter((n) => {
    if (filter === 'all') return true;
    const m = getNoteMeta(n);
    return m.type === filter;
  });

  const taskCount = (data.items || []).filter((n) => getNoteMeta(n).type === 'tasks').length;
  const commCount = (data.items || []).filter((n) => getNoteMeta(n).type === 'commercial').length;

  return (
    <Pop
      label={data.unread ? `${data.unread} ${data.unread === 1 ? 'notificação não lida' : 'notificações não lidas'}` : 'Notificações'}
      width={380}
      className="pm-bell"
      button={
        <>
          <Icon name="notify" size={17} />
          {data.unread > 0 && <b className="pm-bell-n">{data.unread > 9 ? '9+' : data.unread}</b>}
        </>
      }
    >
      {(close) => (
        <div className="pm-notes" data-tour="pm-notifications">
          {/* Header */}
          <div className="pm-notes-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexShrink: 1 }}>
              <strong style={{ fontSize: 14 }}>Notificações</strong>
              {data.unread > 0 && (
                <span style={{ fontSize: 10.5, background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700, padding: '2px 6px', borderRadius: 10, whiteSpace: 'nowrap' }}>
                  {data.unread} nova{data.unread === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexShrink: 0 }}>
              {data.unread > 0 && (
                <button
                  type="button"
                  className="btn small ghost"
                  style={{ fontSize: 11.5, padding: '3px 7px', whiteSpace: 'nowrap' }}
                  onClick={async () => {
                    if (await act(() => api.post('/api/push/notifications/read', { all: true }))) void load();
                    window.dispatchEvent(new Event('pghl:badge'));
                  }}
                >
                  Marcar lidas
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                style={{ padding: '3px 6px', fontSize: 14 }}
                onClick={close}
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Filter Tabs - 3 Col Segmented (Zero Horizontal Scroll) */}
          <div className="pm-note-filters">
            <button
              type="button"
              className={`pm-filter-tab ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              Todas ({(data.items || []).length})
            </button>
            <button
              type="button"
              className={`pm-filter-tab ${filter === 'tasks' ? 'active' : ''}`}
              onClick={() => setFilter('tasks')}
            >
              Tarefas ({taskCount})
            </button>
            <button
              type="button"
              className={`pm-filter-tab ${filter === 'commercial' ? 'active' : ''}`}
              onClick={() => setFilter('commercial')}
            >
              Comercial ({commCount})
            </button>
          </div>

          {/* Test Scenarios - Compact Drawer (Collapsed by default, fits 100% on mobile when open) */}
          <details className="pm-test-drawer" style={{ borderBottom: '1px solid var(--line)', background: 'var(--bg)' }}>
            <summary style={{ padding: '7px 12px', fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>🧪 Simular alertas push</span>
              <span style={{ fontSize: 10, background: 'var(--panel)', padding: '2px 6px', borderRadius: 4, border: '1px solid var(--line)' }}>abrir ▾</span>
            </summary>
            <div style={{ padding: '8px 12px 10px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
              <button type="button" className="btn small secondary" style={{ fontSize: 11, padding: '4px 2px', whiteSpace: 'nowrap', textAlign: 'center' }} disabled={!!testingScenario} onClick={() => fireTest('lead')}>
                🎯 Lead
              </button>
              <button type="button" className="btn small secondary" style={{ fontSize: 11, padding: '4px 2px', whiteSpace: 'nowrap', textAlign: 'center' }} disabled={!!testingScenario} onClick={() => fireTest('sale')}>
                💰 Venda
              </button>
              <button type="button" className="btn small secondary" style={{ fontSize: 11, padding: '4px 2px', whiteSpace: 'nowrap', textAlign: 'center' }} disabled={!!testingScenario} onClick={() => fireTest('overdue')}>
                ⚠️ Atrasada
              </button>
              <button type="button" className="btn small secondary" style={{ fontSize: 11, padding: '4px 2px', whiteSpace: 'nowrap', textAlign: 'center' }} disabled={!!testingScenario} onClick={() => fireTest('assigned')}>
                👤 Atribuída
              </button>
              <button type="button" className="btn small secondary" style={{ fontSize: 11, padding: '4px 2px', whiteSpace: 'nowrap', textAlign: 'center' }} disabled={!!testingScenario} onClick={() => fireTest('done')}>
                ✅ Concluída
              </button>
              <button type="button" className="btn small" style={{ fontSize: 11, padding: '4px 2px', background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700, whiteSpace: 'nowrap', textAlign: 'center' }} disabled={!!testingScenario} onClick={() => fireTest('all_five')}>
                {testingScenario === 'all_five' ? 'Enviando…' : '🚀 5 Avisos'}
              </button>
            </div>
          </details>

          {/* List of items */}
          <div style={{ maxHeight: 'min(55dvh, 420px)', overflowY: 'auto' }}>
            {filteredItems.map((n) => {
              const meta = getNoteMeta(n);
              const isUnread = !n.read_at;

              return (
                <div key={n.id} className="pm-note-wrap">
                  <button
                    type="button"
                    className={`pm-note-item${isUnread ? ' unread' : ''}`}
                    onClick={async () => {
                      if (!n.read_at) await api.post('/api/push/notifications/read', { ids: [n.id] }).catch(() => undefined);
                      close();
                      void load();
                      window.dispatchEvent(new Event('pghl:badge'));
                      const targetPage = n.task_id ? `pm/task/${n.task_id}` : n.link?.startsWith('/app/') ? n.link.slice(5) : n.link ?? 'pm';
                      if (n.location_id && n.location_id !== session.locationId) {
                        session.switchLocation(n.location_id, targetPage);
                      } else {
                        navigate(targetPage);
                      }
                    }}
                  >
                    <div className="pm-note-avatar" style={{ background: meta.bg, color: meta.color }}>
                      <span>{meta.emoji}</span>
                    </div>

                    <div className="grow">
                      <div className="pm-note-meta-line">
                        <span className="pm-note-badge" style={{ color: meta.color, background: meta.bg }}>
                          {meta.label}
                        </span>
                        {n.location_name && (
                          <span className="pm-note-client">{n.location_name}</span>
                        )}
                        <span>·</span>
                        <span>{ago(n.created_at)}</span>
                        {isUnread && <span className="pm-note-dot" title="Não lida" />}
                      </div>

                      <div className="pm-note-title">
                        {(n.title || '').replace(/^[\p{Emoji}\u200d\uFE0F\s]+/u, '').trim() || n.title}
                      </div>
                      {n.body && <div className="pm-note-body">{n.body}</div>}
                    </div>
                  </button>
                  {n.whatsapp_url && (
                    <a className="btn secondary small pm-note-whatsapp" href={n.whatsapp_url} target="_blank" rel="noreferrer">
                      Abrir WhatsApp
                    </a>
                  )}
                </div>
              );
            })}

            {!filteredItems.length && (
              <p className="muted small" style={{ padding: '24px 16px', textAlign: 'center', margin: 0 }}>
                Nenhuma notificação neste filtro. Novos leads, tarefas e mensagens aparecerão aqui.
              </p>
            )}
          </div>

          {/* Footer Action */}
          <div style={{ padding: '10px 12px', borderTop: '1px solid var(--line)', background: 'var(--panel)' }}>
            <button
              type="button"
              className="btn secondary small"
              style={{ width: '100%', fontWeight: 600, minHeight: 38 }}
              onClick={() => {
                close();
                navigate('notifications');
              }}
            >
              ⚙️ Central de Notificações Mobile & Push
            </button>
          </div>
        </div>
      )}
    </Pop>
  );
}

export function PmTopbar() {
  const session = useSession();
  return (
    <>
      {can(session, 'contacts') && <TimerChip />}
      <Bell />
    </>
  );
}
