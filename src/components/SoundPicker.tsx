import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, IconButton, List, Modal, Portal, Text, TouchableRipple, useTheme } from 'react-native-paper';

import HoraNative, { type LibraryFile, type SystemSound } from '../../modules/hora-native';
import { formatClip, stripExtension } from '../core/audio';
import type { RingSettings } from '../core/drafts';

type Choice = Pick<RingSettings, 'soundUri' | 'soundIsSystem' | 'soundLabel'>;

/**
 * Escolhe o som do despertador: o padrão do aparelho, um da biblioteca (o que foi
 * baixado ou recortado) ou outro som de alarme do sistema. Cada linha tem pré-escuta.
 */
export function SoundPicker({ value, onChange }: { value: Choice; onChange: (choice: Choice) => void }) {
  const [open, setOpen] = useState(false);
  const theme = useTheme();

  return (
    <>
      <TouchableRipple
        onPress={() => setOpen(true)}
        borderless
        accessibilityRole="button"
        accessibilityHint="Escolher o som"
        style={[styles.field, { backgroundColor: theme.colors.elevation.level2 }]}
      >
        <View style={styles.fieldContent}>
          <Icon source="music-note" size={22} color={theme.colors.primary} />
          <Text variant="titleMedium" numberOfLines={1} style={styles.grow}>
            {value.soundLabel ?? 'Som de alarme padrão'}
          </Text>
          <Icon source="chevron-right" size={22} color={theme.colors.onSurfaceVariant} />
        </View>
      </TouchableRipple>
      {open ? (
        <PickerModal
          value={value}
          onClose={() => setOpen(false)}
          onPick={(choice) => {
            onChange(choice);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function PickerModal({
  value,
  onPick,
  onClose,
}: {
  value: Choice;
  onPick: (choice: Choice) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [library, setLibrary] = useState<LibraryFile[] | null>(null);
  const [system] = useState<SystemSound[]>(() => HoraNative.systemSounds());
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => {
    HoraNative.listLibrary()
      .then(setLibrary)
      .catch(() => setLibrary([]));
    const sub = HoraNative.addListener('onPreview', (e) => {
      if (!e.playing) setPlaying(null);
    });
    return () => {
      sub.remove();
      HoraNative.previewStop();
    };
  }, []);

  const toggle = (uri: string) => {
    if (playing === uri) {
      HoraNative.previewStop();
      setPlaying(null);
      return;
    }
    setPlaying(uri);
    // Dez segundos bastam para reconhecer o som; o arquivo inteiro seria uma música.
    HoraNative.previewPlay(uri, 0, 10_000, false).then((ok) => {
      if (!ok) setPlaying(null);
    });
  };

  const close = () => {
    HoraNative.previewStop();
    onClose();
  };

  const row = (key: string, title: string, description: string | undefined, choice: Choice, previewUri: string | null) => {
    const selected = value.soundUri === choice.soundUri;
    return (
      <List.Item
        key={key}
        title={title}
        description={description}
        titleNumberOfLines={1}
        style={[styles.row, selected && { backgroundColor: theme.colors.secondaryContainer }]}
        left={(props) => <List.Icon {...props} icon={selected ? 'radio-button-checked' : 'radio-button-unchecked'} />}
        right={() =>
          previewUri ? (
            <IconButton
              icon={playing === previewUri ? 'stop' : 'play-arrow'}
              accessibilityLabel="Ouvir"
              onPress={() => toggle(previewUri)}
            />
          ) : null
        }
        onPress={() => onPick(choice)}
      />
    );
  };

  return (
    <Portal>
      <Modal visible onDismiss={close} contentContainerStyle={[styles.modal, { backgroundColor: theme.colors.surface }]}>
        <Text variant="titleLarge" style={styles.title}>
          Som do despertador
        </Text>
        <ScrollView style={styles.scroll}>
          {row('default', 'Som de alarme padrão', 'O que está configurado no aparelho', { soundUri: null, soundIsSystem: true, soundLabel: null }, null)}

          <List.Subheader>Da biblioteca</List.Subheader>
          {library === null ? (
            <ActivityIndicator style={styles.loading} />
          ) : library.length === 0 ? (
            <Text variant="bodySmall" style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}>
              Nada ainda. Baixe um som de um link ou recorte um trecho na biblioteca.
            </Text>
          ) : (
            library.map((f) =>
              row(
                f.uri,
                stripExtension(f.name),
                f.durationMs > 0 ? formatClip(f.durationMs) : undefined,
                { soundUri: f.uri, soundIsSystem: false, soundLabel: stripExtension(f.name) },
                f.uri,
              ),
            )
          )}
          <Button
            icon="library-music"
            style={styles.libraryButton}
            onPress={() => {
              close();
              router.push('/audio');
            }}
          >
            Abrir a biblioteca (baixar e recortar)
          </Button>

          {system.length > 0 ? <List.Subheader>Do aparelho</List.Subheader> : null}
          {system.map((s) => row(s.uri, s.title, undefined, { soundUri: s.uri, soundIsSystem: true, soundLabel: s.title }, s.uri))}
        </ScrollView>
        <View style={styles.actions}>
          <Button onPress={close}>Fechar</Button>
        </View>
      </Modal>
    </Portal>
  );
}

const styles = StyleSheet.create({
  field: { borderRadius: 20, overflow: 'hidden' },
  fieldContent: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  grow: { flex: 1 },
  modal: { margin: 16, borderRadius: 24, paddingVertical: 16, maxHeight: '88%' },
  title: { paddingHorizontal: 24, paddingBottom: 8 },
  scroll: { flexGrow: 0 },
  row: { paddingHorizontal: 8 },
  loading: { margin: 16 },
  empty: { paddingHorizontal: 24, paddingBottom: 8 },
  libraryButton: { alignSelf: 'flex-start', marginHorizontal: 12 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 8 },
});
