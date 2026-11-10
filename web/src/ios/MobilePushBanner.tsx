// luminus-native-pt: banner de ativacao de push no celular
import { useEffect, useState } from 'react';
import { deviceSubscription, enablePush, isIos, isStandalone, pushSupported } from '../pwa';
import { openInstallGuide } from './InstallSheet';
import { toast, toastError } from '../ui';
import { api } from '../api';

const DISMISS_KEY = 'pghl.push_banner_dismiss';
const SEVEN_DAYS = 7 * 864e5;

export function MobilePushBanner() {
  const [visible, setVisible] = useState(false);
  const [isIosBrowser, setIsIosBrowser] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Check if dismissed
    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
      if (until > Date.now()) return;
    } catch {
      /* ignore */
    }

    const ios = isIos();
    const standalone = isStandalone();
    const isMobile = ios || /Android/i.test(navigator.userAgent) || (typeof matchMedia === 'function' && matchMedia('(max-width: 768px)').matches);

    if (!isMobile) return;

    if (ios && !standalone) {
      setIsIosBrowser(true);
      setVisible(true);
      return;
    }

    if (pushSupported()) {
      deviceSubscription().then((sub) => {
        if (!sub) {
          setIsIosBrowser(false);
          setVisible(true);
        }
      });
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + SEVEN_DAYS));
    } catch {
      /* ignore */
    }
    setVisible(false);
  };

  const handleEnable = async () => {
    setBusy(true);
    try {
      await enablePush();
      toast('Notificações ativadas com sucesso neste aparelho!');
      // Send a test ping so user immediately sees it work
      await api.post('/api/push/test').catch(() => undefined);
      setVisible(false);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="mobile-push-banner"
      role="alert"
      style={{
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 72px)',
        zIndex: 95,
        background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
        color: '#f8fafc',
        border: '1px solid rgba(201, 162, 39, 0.4)',
        borderRadius: 14,
        padding: '12px 14px',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        maxWidth: 540,
        margin: '0 auto',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 24, flexShrink: 0 }}>{isIosBrowser ? '📱' : '🔔'}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <strong style={{ fontSize: 13, lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {isIosBrowser ? 'Ativar Alertas no iPhone' : 'Notificações no Celular'}
          </strong>
          <span style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.3 }}>
            {isIosBrowser
              ? 'Adicione à Tela de Início para receber leads na tela de bloqueio.'
              : 'Receba novos leads, roteiros e tarefas em tempo real.'}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {isIosBrowser ? (
          <button
            type="button"
            className="btn small"
            style={{ background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700, padding: '6px 12px', fontSize: 12, height: 36 }}
            onClick={() => {
              openInstallGuide();
              dismiss();
            }}
          >
            Ver Como
          </button>
        ) : (
          <button
            type="button"
            className="btn small"
            disabled={busy}
            style={{ background: 'var(--brand, #C9A227)', color: '#000', fontWeight: 700, padding: '6px 12px', fontSize: 12, height: 36 }}
            onClick={handleEnable}
          >
            {busy ? 'Ativando…' : 'Ativar'}
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dispensar aviso"
          style={{
            background: 'none',
            border: 'none',
            color: '#94a3b8',
            fontSize: 16,
            padding: '4px 6px',
            cursor: 'pointer',
            lineHeight: 1,
          }}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
