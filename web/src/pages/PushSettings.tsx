// luminus-native-pt: central de notificacoes e push mobile
import { useEffect, useState } from 'react';
import { api, dt } from '../api';
import { Icon } from '../icons';
import { openInstallGuide } from '../ios/InstallSheet';
import { isIosDevice } from '../ios/platform';
import { pushCopy, pushStep } from '../ios/push-flow';
import { deviceSubscription, disablePush, enablePush, isStandalone, promptInstall, pushSupported, useInstallPrompt } from '../pwa';
import { Badge, Spinner, act, confirmAsk, toast, toastError, useLoad } from '../ui';

const deviceLabel = (ua: string) => {
  if (!ua) return 'Dispositivo desconhecido';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Dispositivo';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  return `${br} no ${os}`;
};

const PUSH_KIND_LABELS: Record<string, { title: string; desc: string }> = {
  leads: { title: 'Novos Leads & Formulários', desc: 'Alertas instantâneos quando um novo contato preenche formulários no site ou funil.' },
  approvals: { title: 'Aprovações de Roteiros & Vídeos', desc: 'Notificação imediata quando o cliente aprova ou solicita ajustes em materiais.' },
  messages: { title: 'Mensagens de Clientes & WhatsApp', desc: 'Avisos de novas mensagens na caixa de entrada e atendimentos.' },
  tasks: { title: 'Tarefas & Prazos', desc: 'Tarefas atribuídas a você ou com entrega prevista para o dia.' },
  appointments: { title: 'Agendamentos & Reuniões', desc: 'Novos agendamentos marcados, remarcados ou cancelados na agenda.' },
  payments: { title: 'Pagamentos & Vendas', desc: 'Confirmação de recebimento de faturas e assinaturas de contratos.' },
  uptime: { title: 'Status de Sites & Domínios', desc: 'Alertas imediatos caso um site ou domínio fique instável.' },
  feedback: { title: 'Feedback & Chamados', desc: 'Notificações da equipe e tickets internos de suporte.' },
  canvas: { title: 'Canvas & Menções', desc: 'Menções @você em quadros de planejamento e notas colaborativas.' },
};

/** Central de Notificações Mobile & Desktop */
export function PushSettings() {
  const st = useLoad(() => api.get<any>('/api/push'), []);
  const [sub, setSub] = useState<PushSubscription | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testingScenario, setTestingScenario] = useState<string | null>(null);
  const install = useInstallPrompt();

  useEffect(() => {
    deviceSubscription().then(setSub, () => setSub(null));
  }, []);

  if (!st.data || sub === undefined) return <Spinner />;

  const devices: any[] = st.data.devices ?? [];
  const on = !!sub && devices.some((d) => d.endpoint === sub.endpoint);
  const supported = pushSupported();
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios = isIosDevice(nav);
  const standalone = isStandalone();

  const step = pushStep({
    nav,
    standalone,
    hasPushApi: supported,
    permission: supported ? Notification.permission : 'unsupported',
    subscribed: on,
  });
  const copy = pushCopy(step, ios);

  const toggle = async (want: boolean) => {
    setBusy(true);
    try {
      if (want) {
        setSub(await enablePush());
        toast('Notificações ativadas com sucesso neste aparelho!');
      } else {
        await disablePush();
        setSub(null);
        toast('Notificações desativadas para este aparelho.');
      }
      await st.reload();
      window.dispatchEvent(new Event('pghl:badge'));
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const setPref = async (k: string, v: boolean) => {
    const prefs = await act(() => api.put('/api/push/prefs', { [k]: v }));
    if (prefs) st.setData({ ...st.data, prefs });
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      if (!on) {
        if (confirmAsk('Este aparelho ainda não está registrado para notificações push. Deseja ativá-lo agora para receber o alerta na tela de bloqueio do celular?')) {
          setSub(await enablePush());
          toast('Notificações ativadas! Disparando alerta de teste…');
          await st.reload();
        }
      }
      const res = await api.post<any>('/api/push/test');
      if (res?.message) {
        toast(res.message);
      } else {
        toast('Notificação de teste enviada com sucesso! Verifique a tela de bloqueio e o sino.');
      }
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('pghl:badge'));
    } catch (e) {
      toastError(e);
    } finally {
      setTesting(false);
    }
  };

  const handleScenarioTest = async (scenario: string) => {
    setTestingScenario(scenario);
    try {
      if (!on) {
        if (confirmAsk('Este aparelho ainda não está registrado para notificações push. Deseja ativá-lo agora para receber o alerta na tela de bloqueio do celular?')) {
          setSub(await enablePush());
          toast('Notificações ativadas! Disparando alerta…');
          await st.reload();
        }
      }
      const res = await api.post<any>('/api/push/test', { scenario });
      if (res?.message) {
        toast(res.message);
      } else {
        toast('Notificação de teste enviada com sucesso! Verifique a tela de bloqueio e o sino.');
      }
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('pghl:badge'));
    } catch (e) {
      toastError(e);
    } finally {
      setTestingScenario(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Cabeçalho */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0, fontSize: 20 }}>
            <Icon name="notify" size={22} /> Notificações no Celular & Desktop
          </h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Receba alertas de leads, aprovações de roteiros e prazos em tempo real.
          </p>
        </div>
        <div>
          {on ? (
            <span style={{ fontSize: 13 }}><Badge tone="green">✓ Push Ativo neste aparelho</Badge></span>
          ) : (
            <span style={{ fontSize: 13 }}><Badge tone="yellow">Push Desativado</Badge></span>
          )}
        </div>
      </div>

      {/* Cartão de Status do Dispositivo */}
      <div
        className="push-step"
        style={{
          border: on ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid var(--line)',
          background: on ? 'rgba(16, 185, 129, 0.05)' : 'var(--panel)',
          borderRadius: 14,
          padding: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <strong style={{ fontSize: 16 }}>{copy.title}</strong>
        </div>
        <p className="muted" style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.5 }}>
          {copy.text}
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {copy.button && (
            <button
              type="button"
              className="btn push-enable"
              disabled={busy}
              style={{ background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700 }}
              onClick={() => void toggle(true)}
            >
              <Icon name="notify" /> {copy.button}
            </button>
          )}

          {step === 'needs-install' && (
            <button type="button" className="btn" style={{ background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700 }} onClick={openInstallGuide}>
              📱 Ver Como Adicionar à Tela de Início (Passo a Passo)
            </button>
          )}

          {on && (
            <button type="button" className="btn secondary small" disabled={busy} onClick={() => void toggle(false)}>
              Desativar notificações neste aparelho
            </button>
          )}

          <button
            type="button"
            className="btn secondary"
            disabled={testing || !!testingScenario}
            style={{ fontWeight: 600 }}
            onClick={handleTest}
          >
            {testing ? 'Disparando teste...' : '🚀 Alerta Geral de Teste'}
          </button>
        </div>
      </div>

      {/* Teste dos Cenários Operacionais Solicitados */}
      <div
        style={{
          background: 'var(--panel)',
          border: '1px solid var(--line)',
          borderRadius: 14,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <strong style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
            🧪 Testar Cenários Operacionais no Celular
          </strong>
          <span className="muted small" style={{ fontSize: 12 }}>
            Simula alertas reais de campanhas, funis e tarefas
          </span>
        </div>
        <p className="muted small" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
          Toque em qualquer botão abaixo para disparar o aviso imediatamente para a tela de bloqueio do seu iPhone/Android e registrar o card formatado no sino:
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="btn small secondary"
            disabled={!!testingScenario || testing}
            onClick={() => void handleScenarioTest('lead')}
          >
            {testingScenario === 'lead' ? 'Enviando…' : '🎯 Lead Novo'}
          </button>

          <button
            type="button"
            className="btn small secondary"
            disabled={!!testingScenario || testing}
            onClick={() => void handleScenarioTest('sale')}
          >
            {testingScenario === 'sale' ? 'Enviando…' : '💰 Compra Aprovada'}
          </button>

          <button
            type="button"
            className="btn small secondary"
            disabled={!!testingScenario || testing}
            onClick={() => void handleScenarioTest('overdue')}
          >
            {testingScenario === 'overdue' ? 'Enviando…' : '⚠️ Tarefa Atrasada'}
          </button>

          <button
            type="button"
            className="btn small secondary"
            disabled={!!testingScenario || testing}
            onClick={() => void handleScenarioTest('assigned')}
          >
            {testingScenario === 'assigned' ? 'Enviando…' : '👤 Tarefa Atribuída'}
          </button>

          <button
            type="button"
            className="btn small secondary"
            disabled={!!testingScenario || testing}
            onClick={() => void handleScenarioTest('done')}
          >
            {testingScenario === 'done' ? 'Enviando…' : '✅ Tarefa Concluída'}
          </button>

          <button
            type="button"
            className="btn small"
            style={{ background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700 }}
            disabled={!!testingScenario || testing}
            onClick={() => void handleScenarioTest('all_five')}
          >
            {testingScenario === 'all_five' ? 'Disparando os 5 avisos…' : '🚀 Disparar Todos os 5 Avisos'}
          </button>
        </div>
      </div>

      {/* Guia Rápido Mobile para iPhone e Android */}
      <div style={{ background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px' }}>
        <strong style={{ fontSize: 14, display: 'block', marginBottom: 6 }}>💡 Como funciona no celular:</strong>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.6, color: 'var(--text-muted, #94a3b8)' }}>
          <li><strong>No iPhone (iOS):</strong> A Apple exige que a plataforma seja adicionada à Tela de Início (Safari → Compartilhar ⎋ → "Adicionar à Tela de Início"). Abra o app pelo ícone criado e ative as notificações.</li>
          <li><strong>No Android:</strong> Funciona direto no Chrome ou instalando o aplicativo Web. Basta tocar no botão "Ativar Notificações" e permitir no navegador.</li>
          <li><strong>Notificações no Sino:</strong> Mesmo sem push no celular, todas as novidades aparecem instantaneamente no sino 🔔 no topo da tela.</li>
        </ul>
      </div>

      {/* Tipos de Alerta */}
      <div>
        <h3 style={{ fontSize: 16, margin: '10px 0 12px' }}>O que você deseja receber:</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {Object.entries(PUSH_KIND_LABELS).map(([k, meta]) => (
            <label
              key={k}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid var(--line)',
                background: 'var(--panel)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={st.data.prefs[k] !== false}
                onChange={(e) => setPref(k, e.target.checked)}
                style={{ width: 18, height: 18, marginTop: 2, cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <strong style={{ fontSize: 14 }}>{meta.title}</strong>
                <span className="muted small" style={{ fontSize: 12 }}>{meta.desc}</span>
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Dispositivos Conectados */}
      {devices.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <h3 style={{ fontSize: 15, margin: '0 0 10px' }}>Aparelhos conectados para notificações push ({devices.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {devices.map((d) => {
              const isCurrent = d.endpoint === sub?.endpoint;
              return (
                <div
                  key={d.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: isCurrent ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid var(--line)',
                    background: isCurrent ? 'rgba(16, 185, 129, 0.05)' : 'var(--panel)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>
                      {deviceLabel(d.user_agent)} {isCurrent && <Badge tone="green">Este aparelho</Badge>}
                    </div>
                    <div className="muted small" style={{ fontSize: 12 }}>
                      Conectado desde {dt(d.created_at)}
                      {d.last_ok_at ? ` · Última entrega: ${dt(d.last_ok_at)}` : ''}
                      {d.last_error ? ` · Falha: ${d.last_error}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn small ghost"
                    style={{ color: '#ef4444' }}
                    onClick={async () => {
                      if (await act(() => api.del(`/api/push/devices/${d.id}`), 'Aparelho desconectado')) {
                        st.reload();
                      }
                    }}
                  >
                    Desconectar
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PWA Install se disponível no navegador */}
      {install && (
        <div style={{ marginTop: 8 }}>
          <button type="button" className="btn small" onClick={() => void promptInstall()}>
            <Icon name="install" /> Instalar aplicativo Luminus no dispositivo
          </button>
        </div>
      )}
    </div>
  );
}
