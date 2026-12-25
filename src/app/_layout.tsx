import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ActivityIndicator, PaperProvider, Text } from 'react-native-paper';
import { pt, registerTranslation } from 'react-native-paper-dates';

import migrations from '../../drizzle/migrations';
import { LOCALE } from '../components/fields';
import { renderPaperIcon } from '../components/Icon';
import { db } from '../db/client';
import { seedDemoDataOnce } from '../dev/webDemo';
import { useEngine } from '../engine/useEngine';
import { darkTheme, lightTheme } from '../theme';

registerTranslation(LOCALE, pt);

// A imagem de carregamento fica até o banco abrir (ver DatabaseGate).
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme();
  const theme = scheme === 'light' ? lightTheme : darkTheme;

  return (
    <GestureHandlerRootView style={styles.fill}>
      <PaperProvider theme={theme} settings={{ icon: renderPaperIcon }}>
        <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
        <DatabaseGate>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              contentStyle: { backgroundColor: theme.colors.background },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="alarm/[id]" options={{ title: 'Despertador' }} />
            <Stack.Screen name="event/[id]" options={{ title: 'Evento' }} />
            <Stack.Screen name="audio/index" options={{ title: 'Biblioteca de sons' }} />
            <Stack.Screen name="audio/trim" options={{ title: 'Recortar' }} />
            <Stack.Screen name="settings" options={{ title: 'Ajustes' }} />
          </Stack>
        </DatabaseGate>
      </PaperProvider>
    </GestureHandlerRootView>
  );
}

/** Nada abre antes de o banco estar na versão atual do schema. */
function DatabaseGate({ children }: { children: React.ReactNode }) {
  const { success, error } = useMigrations(db, migrations);
  const settled = success || Boolean(error);

  useEffect(() => {
    if (settled) SplashScreen.hide();
  }, [settled]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text variant="titleMedium">Não consegui preparar o banco de dados.</Text>
        <Text variant="bodySmall" selectable>
          {error.message}
        </Text>
      </View>
    );
  }
  if (!success) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  return <EngineSync>{children}</EngineSync>;
}

/** Só depois das migrações: o retrato que vai para o motor sai do banco. */
function EngineSync({ children }: { children: React.ReactNode }) {
  // Uma vez, antes da primeira tela: na web, banco vazio ganha dados de exemplo.
  useState(seedDemoDataOnce);
  useEngine();
  return children;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
});
