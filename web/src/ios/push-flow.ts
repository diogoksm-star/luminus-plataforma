import { type NavLike, IOS_PUSH_MIN, atLeast, iosVersion, isIosDevice } from './platform';

/**
 * Where a person is on the way to push messages on this device – pure, so the iPhone/iPad rules are tested
 * (tests/ios-logic.test.ts). On iOS push exists only in the app installed on the home screen (iOS/iPadOS 16.4+), and the
 * permission may only be asked from a tap – so the settings page shows an explicit button for the step that is next.
 */

export type PushStep = 'needs-install' | 'ios-too-old' | 'unsupported' | 'blocked' | 'ready' | 'reconnect' | 'on';

export interface PushEnv {
  nav: NavLike;
  standalone: boolean;
  /** serviceWorker + PushManager + Notification exist. */
  hasPushApi: boolean;
  permission: NotificationPermission | 'unsupported';
  /** This device has a subscription the server knows. */
  subscribed: boolean;
}

export function pushStep(e: PushEnv): PushStep {
  const ios = isIosDevice(e.nav);
  // iOS Safari in a tab has no PushManager at all: that is "install first", not "unsupported".
  if (ios && !e.standalone) return 'needs-install';
  if (ios && !atLeast(iosVersion(e.nav), IOS_PUSH_MIN[0], IOS_PUSH_MIN[1])) return 'ios-too-old';
  if (!e.hasPushApi) return 'unsupported';
  if (e.permission === 'denied') return 'blocked';
  if (e.subscribed) return 'on';
  return e.permission === 'granted' ? 'reconnect' : 'ready';
}

export interface PushCopy {
  title: string;
  text: string;
  /** Label of the button for this step ('' = no button). */
  button: string;
}

export function pushCopy(step: PushStep, ios: boolean): PushCopy {
  switch (step) {
    case 'needs-install':
      return {
        title: 'Adicione à Tela de Início no iPhone',
        text: 'No iPhone e iPad, a Apple exige que o app seja adicionado à Tela de Início para liberar notificações push: toque em Compartilhar (⎋) na barra do Safari → "Adicionar à Tela de Início", abra o aplicativo por lá e ative as notificações.',
        button: '',
      };
    case 'ios-too-old':
      return {
        title: 'Requer iOS 16.4 ou mais recente',
        text: 'Notificações push em Web Apps no iPhone exigem iOS 16.4 ou superior. Atualize seu sistema para receber alertas na tela de bloqueio.',
        button: '',
      };
    case 'unsupported':
      return {
        title: 'Navegador não suporta Push',
        text: 'Este navegador não oferece suporte à API Push. Utilize Safari (instalado), Chrome, Edge ou Firefox.',
        button: '',
      };
    case 'blocked':
      return {
        title: 'Notificações bloqueadas nas permissões',
        text: ios
          ? 'Abra Ajustes do iPhone → Notificações → procure este app e ative Permitir Notificações. Depois retorne aqui.'
          : 'Permita as notificações nas configurações do navegador (ícone de cadeado ao lado do endereço).',
        button: '',
      };
    case 'ready':
      return {
        title: 'Ativar Notificações neste aparelho',
        text: 'Receba alertas instantâneos de novos leads, mensagens de clientes, tarefas atribuídas e roteiros aprovados — direto na tela de bloqueio.',
        button: '🔔 Ativar Notificações Push',
      };
    case 'reconnect':
      return {
        title: 'Reconectar notificações do dispositivo',
        text: 'As notificações estão autorizadas no aparelho, mas a conexão precisa ser renovada. Toque abaixo para reconectar.',
        button: 'Reconectar Notificações',
      };
    case 'on':
      return {
        title: 'Notificações Ativas neste aparelho',
        text: 'Este dispositivo está configurado e pronto para receber notificações push em tempo real.',
        button: '',
      };
  }
}
