import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

export type IconName = ComponentProps<typeof MaterialIcons>['name'];

type Props = { name: string; size?: number; color?: string };

/**
 * Ícones do app: Material Icons.
 *
 * O Paper usa nomes do Material Community Icons nos próprios componentes (a seta de
 * um menu, o "x" de um chip). Esses nomes caem no MCI quando não existem no Material
 * Icons, em vez de virarem um "?" na tela.
 *
 * Nome minúsculo de propósito: o Paper chama isto como função (`settings.icon(props)`),
 * não como componente. Com nome de componente, o React Compiler o memoizaria com hooks,
 * e hook fora de um componente derruba o app ("Invalid hook call").
 */
export function renderPaperIcon({ name, size, color }: Props) {
  if (name in MaterialIcons.glyphMap) {
    return <MaterialIcons name={name as IconName} size={size} color={color} />;
  }
  return (
    <MaterialCommunityIcons
      name={name as ComponentProps<typeof MaterialCommunityIcons>['name']}
      size={size}
      color={color}
    />
  );
}
