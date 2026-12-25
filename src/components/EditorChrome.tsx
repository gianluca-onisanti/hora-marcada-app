import { router } from 'expo-router';
import { StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Button, IconButton, useTheme } from 'react-native-paper';

/** Vermelho de ação destrutiva. */
export const DANGER = '#FF6B6B';

type Fallback = '/' | '/agenda';

/**
 * Sai do editor. Aberto direto (link, notificação, recarga na web) não há para onde
 * voltar: o `back` seria ignorado, então vai para a lista de onde ele viria.
 */
export function leaveEditor(fallback: Fallback) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/**
 * Base do cabeçalho dos editores (despertador e evento): voltar à esquerda. O nome
 * editável ([HeaderNameInput]) vai no meio e o disquete ([HeaderSave]) à direita.
 */
export function editorHeader(fallback: Fallback) {
  return {
    // Voltar explícito: aparece mesmo quando a tela é aberta direto (sem histórico).
    headerBackVisible: false,
    headerLeft: () => (
      <IconButton
        icon="arrow-back"
        accessibilityLabel="Voltar"
        onPress={() => leaveEditor(fallback)}
        style={styles.back}
      />
    ),
  };
}

export function HeaderSave({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return <IconButton icon="save" accessibilityLabel="Salvar" iconColor={theme.colors.primary} onPress={onPress} />;
}

export function HeaderNameInput({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  return (
    // Largura explícita: o cabeçalho nativo do Android não estica o título sozinho.
    <View style={[styles.nameRow, { width: Math.max(120, width - 168) }]}>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.onSurfaceVariant}
        accessibilityLabel={label}
        returnKeyType="done"
        maxLength={60}
        style={[styles.nameInput, { color: theme.colors.onSurface }]}
      />
    </View>
  );
}

/** O único botão do pé da tela: excluir, contornado de vermelho. */
export function DeleteButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.actions}>
      <Button icon="delete-outline" mode="outlined" textColor={DANGER} style={styles.delete} onPress={onPress}>
        {label}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { marginRight: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  nameInput: { flex: 1, fontSize: 20, fontWeight: '500', paddingVertical: 4 },
  actions: { padding: 16 },
  delete: { borderColor: DANGER },
});
