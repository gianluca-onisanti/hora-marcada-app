import { MaterialIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import type { IconName } from './Icon';

type Props = { icon: IconName; title: string; body: string };

export function EmptyState({ icon, title, body }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.root}>
      <MaterialIcons name={icon} size={56} color={theme.colors.onSurfaceVariant} />
      <Text variant="titleMedium" style={styles.center}>
        {title}
      </Text>
      <Text variant="bodyMedium" style={[styles.center, { color: theme.colors.onSurfaceVariant }]}>
        {body}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  center: { textAlign: 'center' },
});
