import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import HoraNative, { type SettingKind, type SystemChecks } from '../../modules/hora-native';

export type HealthItem = {
  kind: SettingKind;
  title: string;
  /** O que acontece se ficar assim. */
  consequence: string;
  ok: boolean;
  /** Crítico = o despertador pode simplesmente não tocar. */
  critical: boolean;
  fix: string;
};

/** Traduz as checagens do sistema em itens com consequência e conserto. */
export function healthItems(c: SystemChecks): HealthItem[] {
  return [
    {
      kind: 'exactAlarm',
      title: 'Alarme exato',
      consequence: 'Sem isto o Android pode atrasar o toque em vários minutos.',
      ok: c.exactAlarm,
      critical: true,
      fix: 'Permitir',
    },
    {
      kind: 'notifications',
      title: 'Notificações',
      consequence: 'Sem elas o som toca, mas a tela do despertador e os botões não aparecem.',
      ok: c.notifications,
      critical: true,
      fix: 'Ativar',
    },
    {
      kind: 'fullScreenIntent',
      title: 'Tela cheia sobre o bloqueio',
      consequence: 'Sem isto o despertador vira só uma notificação com a tela bloqueada.',
      ok: c.fullScreenIntent,
      critical: true,
      fix: 'Permitir',
    },
    {
      kind: 'alarmChannel',
      title: 'Canal "Despertadores tocando"',
      consequence: 'Com o canal rebaixado ou desligado, a tela cheia não abre.',
      ok: c.alarmChannel,
      critical: true,
      fix: 'Ajustar',
    },
    {
      kind: 'alarmVolume',
      title: 'Volume de alarme',
      consequence: 'O volume de alarme do aparelho está no zero: o despertador tocaria mudo.',
      ok: c.alarmVolume > 0,
      critical: true,
      fix: 'Ajustar',
    },
    {
      kind: 'batteryUnrestricted',
      title: 'Bateria sem restrição',
      consequence:
        'Alguns fabricantes matam apps em segundo plano mesmo com alarme agendado. Liberar evita surpresas.',
      ok: c.batteryUnrestricted,
      critical: false,
      fix: 'Liberar',
    },
  ];
}

function read(): SystemChecks | null {
  try {
    return HoraNative.systemChecks();
  } catch {
    return null;
  }
}

/**
 * As checagens do sistema, relidas ao focar a tela e ao voltar para o app — que é
 * exatamente quando alguém acabou de mexer nas configurações.
 */
export function useSystemChecks(): [SystemChecks | null, () => void] {
  const [checks, setChecks] = useState<SystemChecks | null>(() => read());
  const refresh = useCallback(() => setChecks(read()), []);

  useFocusEffect(refresh);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return [checks, refresh];
}
