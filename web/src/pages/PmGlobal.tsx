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

function Bell() {
  const session = useSession();
  const [data, setData] = useState<{ unread: number; items: Note[] }>({ unread: 0, items: [] });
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
  return (
    <Pop
      label={data.unread ? `${data.unread} ${data.unread === 1 ? 'notificação não lida' : 'notificações não lidas'}` : 'Notificações'}
      width={340}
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
          <div className="pm-notes-head">
            <strong>Notificações</strong>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                type="button"
                className="btn small ghost"
                title="Disparar notificação de teste"
                onClick={async () => {
                  const res = await api.post<any>('/api/push/test');
                  if (res?.sent) {
                    toast('✓ Notificação de teste enviada com sucesso para o seu celular!');
                  } else if (res?.message) {
                    toast(res.message);
                  }
                  void load();
                  window.dispatchEvent(new Event('pghl:badge'));
                }}
              >
                Testar
              </button>
              {data.unread > 0 && (
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={async () => {
                    if (await act(() => api.post('/api/push/notifications/read', { all: true }))) void load();
                    window.dispatchEvent(new Event('pghl:badge'));
                  }}
                >
                  Marcar lidas
                </button>
              )}
            </div>
          </div>
          {data.items.map((n) => (
            <div key={n.id} className="pm-note-wrap">
            <button
              type="button"
              className={`pm-note-item${n.read_at ? '' : ' unread'}`}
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
              <Icon name={(ICONS[n.kind] ?? 'notify') as any} size={15} />
              <span className="grow">
                <strong>{n.title}</strong>
                {n.location_name && <span className="muted small">{n.location_name}</span>}
                {n.body && <span className="muted small">{n.body}</span>}
                <span className="muted small">{ago(n.created_at)}</span>
              </span>
            </button>
            {n.whatsapp_url && <a className="btn secondary small pm-note-whatsapp" href={n.whatsapp_url} target="_blank" rel="noreferrer">Abrir WhatsApp</a>}
            </div>
          ))}
          {!data.items.length && <p className="muted small" style={{ padding: 12 }}>Nenhuma nova notificação por aqui. Menções, atribuições e prazos aparecerão neste painel.</p>}
          <button type="button" className="btn secondary small" style={{ margin: '8px 12px 12px', width: 'calc(100% - 24px)', fontWeight: 600 }} onClick={() => { close(); navigate('notifications'); }}>⚙️ Configurar notificações no celular (Push)</button>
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
