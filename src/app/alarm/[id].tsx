import { useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, type ScrollViewInstance } from 'react-native';
import { Banner, Button, Dialog, Divider, HelperText, List, Portal, Switch, Text } from 'react-native-paper';

import HoraNative from '../../../modules/hora-native';
import { DeleteButton, editorHeader, HeaderNameInput, HeaderSave, leaveEditor } from '../../components/EditorChrome';
import { ChoiceChips, Section } from '../../components/fields';
import { FolderPicker } from '../../components/FolderPicker';
import { RecurrenceField } from '../../components/RecurrenceEditor';
import { TimeCarousel } from '../../components/TimeCarousel';
import { RingSettingsEditor } from '../../components/RingSettingsEditor';
import {
  alarmDraftOf,
  alarmRings,
  DURATION_OPTIONS,
  formatDuration,
  newAlarmDraft,
  validateAlarm,
  type AlarmDraft,
} from '../../core/drafts';
import { fromNow, when } from '../../core/format';
import { outlook } from '../../core/nextFire';
import { MAX_RINGS } from '../../db/schema';
import { deleteAlarm, getAlarm, saveAlarm } from '../../db/repository';

export default function AlarmEditorScreen() {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const [draft, setDraft] = useState<AlarmDraft>(() => {
    const existing = isNew ? null : getAlarm(Number(id));
    return existing ? alarmDraftOf(existing, existing.rings) : newAlarmDraft();
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<AlarmDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const preview = useMemo(() => {
    if (validateAlarm(draft).length > 0) return null;
    return outlook(alarmRings(draft), draft.recurrence, new Date(), null).next;
  }, [draft]);

  const save = () => {
    const problems = validateAlarm(draft);
    setErrors(problems);
    // Os erros ficam no fim da tela, longe do disquete no cabeçalho: rola até eles.
    if (problems.length > 0) {
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
      return;
    }
    try {
      saveAlarm(draft);
    } catch (e) {
      // Nada foi gravado (é uma transação só): o rascunho continua na tela para tentar de novo.
      setErrors([`Não consegui salvar: ${e instanceof Error ? e.message : String(e)}`]);
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
      return;
    }
    leaveEditor('/');
  };

  return (
    <>
      <Stack.Screen
        options={{
          ...editorHeader('/'),
          title: isNew ? 'Novo despertador' : 'Sem nome',
          headerTitle: () => (
            <HeaderNameInput
              value={draft.label}
              onChange={(label) => set({ label })}
              placeholder={isNew ? 'Novo despertador' : 'Sem nome'}
              label="Nome do despertador"
            />
          ),
          headerRight: () => <HeaderSave onPress={save} />,
        }}
      />
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!HoraNative.canRing && Platform.OS !== 'web' ? (
          <Banner visible icon="info-outline">
            Este build do app não tem o motor de alarme: os despertadores ficam salvos, mas não tocam.
          </Banner>
        ) : null}

        <TimeCarousel times={draft.times} onChange={(times) => set({ times })} max={MAX_RINGS} />

        <Section title="Repetição">
          <RecurrenceField
            value={draft.recurrence}
            onChange={(recurrence) => set({ recurrence })}
            caption={preview ? `Próximo toque ${when(preview.at)} · ${fromNow(preview.at)}` : 'Não vai tocar assim'}
            captionIsError={!preview}
          />
        </Section>

        <Section title="Pasta">
          <FolderPicker value={draft.folderId} onChange={(folderId) => set({ folderId })} />
        </Section>

        <Divider style={styles.divider} />
        <RingSettingsEditor value={draft} onChange={(settings) => set(settings)} />

        <Divider style={styles.divider} />
        <Section title="Na agenda">
          <List.Item
            title="Ocupar tempo na agenda"
            style={styles.flatItem}
            right={() => (
              <Switch
                value={draft.agendaDurationMin !== null}
                onValueChange={(on) => set({ agendaDurationMin: on ? 30 : null })}
              />
            )}
          />
          {draft.agendaDurationMin !== null ? (
            <ChoiceChips
              options={DURATION_OPTIONS}
              value={draft.agendaDurationMin as (typeof DURATION_OPTIONS)[number]}
              onChange={(agendaDurationMin) => set({ agendaDurationMin })}
              label={formatDuration}
            />
          ) : null}
        </Section>

        {errors.map((e) => (
          <HelperText key={e} type="error" visible style={styles.error}>
            {e}
          </HelperText>
        ))}

        {!isNew ? <DeleteButton label="Excluir despertador" onPress={() => setConfirmDelete(true)} /> : null}
      </ScrollView>

      <Portal>
        <Dialog visible={confirmDelete} onDismiss={() => setConfirmDelete(false)}>
          <Dialog.Title>Excluir despertador?</Dialog.Title>
          <Dialog.Content>
            <Text>Ele some da lista e da agenda.</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirmDelete(false)}>Cancelar</Button>
            <Button
              onPress={() => {
                setConfirmDelete(false);
                deleteAlarm(Number(id));
                leaveEditor('/');
              }}
            >
              Excluir
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 48 },
  divider: { marginVertical: 8 },
  flatItem: { paddingHorizontal: 0 },
  error: { paddingHorizontal: 16 },
});
