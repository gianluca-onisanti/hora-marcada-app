import { MD3DarkTheme, MD3LightTheme, type MD3Theme } from 'react-native-paper';

/** A paleta do Alvorada, para o V2 continuar com a mesma cara. */
export const palette = {
  purple: '#7C5CFF',
  purpleDeep: '#5B3FD9',
  purpleGlow: '#A78BFF',
  mint: '#3DDC97',
  mintDeep: '#1F9E6E',
  amber: '#FFB020',
  inkBase: '#0B0716',
  inkSurface: '#120E22',
  inkElevated: '#1E1834',
  inkVariant: '#241C42',
  inkText: '#EDE9F7',
  inkTextMuted: '#B9B0D4',
};

/** Cores que um evento pode ter na agenda. `null` (a padrão) usa o primaryContainer. */
export const EVENT_COLORS = ['#3DDC97', '#4FA3FF', '#FFB020', '#FF6B6B', '#E26BFF', '#8A8F98'] as const;

export const darkTheme: MD3Theme = {
  ...MD3DarkTheme,
  colors: {
    ...MD3DarkTheme.colors,
    primary: palette.purpleGlow,
    onPrimary: palette.inkBase,
    primaryContainer: palette.purpleDeep,
    onPrimaryContainer: palette.inkText,
    secondary: palette.mint,
    onSecondary: palette.inkBase,
    secondaryContainer: palette.inkVariant,
    onSecondaryContainer: palette.inkText,
    tertiary: palette.amber,
    background: palette.inkBase,
    onBackground: palette.inkText,
    surface: palette.inkSurface,
    onSurface: palette.inkText,
    surfaceVariant: palette.inkVariant,
    onSurfaceVariant: palette.inkTextMuted,
    elevation: {
      ...MD3DarkTheme.colors.elevation,
      level1: palette.inkSurface,
      level2: palette.inkElevated,
      level3: palette.inkElevated,
    },
  },
};

export const lightTheme: MD3Theme = {
  ...MD3LightTheme,
  colors: {
    ...MD3LightTheme.colors,
    primary: palette.purpleDeep,
    primaryContainer: '#E6DEFF',
    onPrimaryContainer: '#1C0B5E',
    secondary: palette.mintDeep,
    tertiary: '#B87400',
  },
};
