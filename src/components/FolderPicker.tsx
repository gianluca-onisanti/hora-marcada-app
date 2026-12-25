import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Button, Icon, IconButton, Modal, Portal, Text, TouchableRipple, useTheme } from 'react-native-paper';

import { createFolder, useFolders } from '../db/repository';

/**
 * A pasta do despertador: uma linha que abre a lista num modal. Tocar numa pasta
 * escolhe; tocar na escolhida tira a escolha (fica sem pasta). Dá para criar uma ali.
 */
export function FolderPicker({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const theme = useTheme();
  const folders = useFolders();
  const [open, setOpen] = useState(false);
  const current = folders.find((f) => f.id === value) ?? null;

  const pick = (id: number | null) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <>
      <TouchableRipple
        onPress={() => setOpen(true)}
        borderless
        accessibilityRole="button"
        style={[styles.field, { backgroundColor: theme.colors.elevation.level2 }]}
      >
        <View style={styles.fieldContent}>
          <Icon
            source={current ? 'folder' : 'folder-open'}
            size={22}
            color={current ? theme.colors.primary : theme.colors.onSurfaceVariant}
          />
          <Text
            variant="titleMedium"
            style={[styles.grow, !current && { color: theme.colors.onSurfaceVariant }]}
          >
            {current?.name ?? 'Sem pasta'}
          </Text>
          <Icon source="chevron-right" size={22} color={theme.colors.onSurfaceVariant} />
        </View>
      </TouchableRipple>

      {open ? (
        <Portal>
          <Modal
            visible
            onDismiss={() => setOpen(false)}
            contentContainerStyle={[styles.modal, { backgroundColor: theme.colors.surface }]}
          >
            <Text variant="titleLarge" style={styles.title}>
              Pasta
            </Text>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
              {folders.map((folder) => {
                const selected = folder.id === value;
                return (
                  <TouchableRipple
                    key={folder.id}
                    onPress={() => pick(selected ? null : folder.id)}
                    borderless
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    style={[styles.row, selected && { backgroundColor: theme.colors.secondaryContainer }]}
                  >
                    <View style={styles.rowContent}>
                      <Icon
                        source="folder"
                        size={20}
                        color={selected ? theme.colors.primary : theme.colors.onSurfaceVariant}
                      />
                      <Text variant="bodyLarge" style={styles.grow}>
                        {folder.name}
                      </Text>
                      {selected ? <Icon source="check" size={20} color={theme.colors.primary} /> : null}
                    </View>
                  </TouchableRipple>
                );
              })}
              <NewFolderRow onCreated={pick} />
            </ScrollView>
            <View style={styles.actions}>
              <Button onPress={() => setOpen(false)}>Fechar</Button>
            </View>
          </Modal>
        </Portal>
      ) : null}
    </>
  );
}

/** "Nova pasta", que vira um campo de nome ao ser tocada. */
function NewFolderRow({ onCreated }: { onCreated: (id: number) => void }) {
  const theme = useTheme();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  const create = () => {
    if (!name.trim()) return;
    onCreated(createFolder(name));
  };

  if (!naming) {
    return (
      <TouchableRipple onPress={() => setNaming(true)} borderless accessibilityRole="button" style={styles.row}>
        <View style={styles.rowContent}>
          <Icon source="create-new-folder" size={20} color={theme.colors.primary} />
          <Text variant="bodyLarge" style={[styles.grow, { color: theme.colors.primary }]}>
            Nova pasta
          </Text>
        </View>
      </TouchableRipple>
    );
  }

  return (
    <View style={[styles.row, styles.rowContent, styles.naming, { borderColor: theme.colors.primary }]}>
      <Icon source="create-new-folder" size={20} color={theme.colors.primary} />
      <TextInput
        autoFocus
        value={name}
        onChangeText={setName}
        onSubmitEditing={create}
        placeholder="Nome da pasta"
        placeholderTextColor={theme.colors.onSurfaceVariant}
        returnKeyType="done"
        style={[styles.grow, styles.input, { color: theme.colors.onSurface }]}
      />
      <IconButton icon="check" size={20} disabled={!name.trim()} onPress={create} accessibilityLabel="Criar pasta" />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { borderRadius: 20, overflow: 'hidden' },
  fieldContent: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  grow: { flex: 1 },
  modal: { margin: 16, borderRadius: 28, paddingVertical: 20, maxHeight: '80%' },
  title: { paddingHorizontal: 24, paddingBottom: 8 },
  scroll: { flexGrow: 0 },
  list: { paddingHorizontal: 16 },
  row: { borderRadius: 14, overflow: 'hidden' },
  rowContent: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, minHeight: 48 },
  naming: { borderWidth: 1, paddingRight: 0 },
  input: { fontSize: 16, paddingVertical: 10 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 12 },
});
