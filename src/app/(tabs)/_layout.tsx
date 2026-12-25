import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';
import { IconButton, useTheme } from 'react-native-paper';

import type { IconName } from '../../components/Icon';

/**
 * A barra de abas entrega `ColorValue` (que aceita número), e o `@expo/vector-icons`
 * só aceita string. As cores do tema são sempre strings, então a conversão é segura.
 */
function tabIcon(name: IconName) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <MaterialIcons name={name} color={color as string} size={size} />;
  };
}

export default function TabsLayout() {
  const theme = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.surfaceVariant,
        },
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.onSurfaceVariant,
        sceneStyle: { backgroundColor: theme.colors.background },
        headerRight: () => (
          <IconButton icon="settings" accessibilityLabel="Ajustes" onPress={() => router.push('/settings')} />
        ),
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Despertadores', tabBarIcon: tabIcon('alarm') }} />
      <Tabs.Screen name="agenda" options={{ title: 'Agenda', tabBarIcon: tabIcon('calendar-today') }} />
    </Tabs>
  );
}
