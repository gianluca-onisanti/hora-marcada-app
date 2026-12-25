import { useEffect } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';

import HoraNative from '../../modules/hora-native';
import { applyNativeChanges, refreshSnoozes, syncEngine } from './engine';

/**
 * Mantém o motor nativo em dia com o banco: ao abrir o app, ao voltar para ele e
 * quando o motor avisa que mudou algo (uma soneca, um despertador único que se foi).
 *
 * Sincronizar a cada volta para o app é barato e cobre o que nenhum evento avisa: o
 * fuso mudou numa viagem, ou um APK novo foi instalado por cima.
 */
export function useEngine() {
  useEffect(() => {
    if (!HoraNative.canRing) return;

    const catchUp = () => {
      applyNativeChanges();
      syncEngine();
    };
    catchUp();
    void askForNotifications();

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') catchUp();
    });
    const native = HoraNative.addListener('onChange', () => {
      if (applyNativeChanges()) syncEngine();
      refreshSnoozes();
    });
    return () => {
      appState.remove();
      native.remove();
    };
  }, []);
}

/**
 * A partir do Android 13 a notificação precisa de permissão em runtime — e é a
 * notificação do despertador que carrega a tela cheia e os botões de soneca e desligar.
 * Sem ela o som toca, mas não há onde tocar para calar.
 */
async function askForNotifications() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (await PermissionsAndroid.check(permission)) return;
  await PermissionsAndroid.request(permission);
}
