import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import HoraNative from '../../modules/hora-native';

/**
 * Quais sons escolhidos não dá mais para tocar — o arquivo foi apagado da pasta, ou é
 * de outra instalação e falta a permissão de ler áudio. O despertador não fica mudo (o
 * motor cai no som padrão), mas quem escolheu o som merece saber antes das 6h.
 *
 * Confere ao focar a tela: é quando alguém volta do gerenciador de arquivos.
 */
export function useMissingSounds(uris: (string | null)[]): ReadonlySet<string> {
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  const key = [...new Set(uris.filter((u): u is string => !!u))].sort().join('\n');

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const list = key ? key.split('\n') : [];
      HoraNative.checkSounds(list)
        .then((result) => {
          if (alive) setMissing(new Set(list.filter((u) => result[u] === false)));
        })
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [key]),
  );

  return missing;
}
