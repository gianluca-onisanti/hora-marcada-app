import { useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Banner, Button, Dialog, Divider, HelperText, Portal, Text, TextInput, useTheme } from 'react-native-paper';

import HoraNative from '../../../modules/hora-native';
import { DeleteButton, editorHeader, HeaderNameInput, HeaderSave, leaveEditor } from '../../components/EditorChrome';
import { Section, ToggleTile } from '../../components/fields';
import { FolderPicker } from '../../components/FolderPicker';
import { RecurrenceField } from '../../components/RecurrenceEditor';
import { RingSettingsEditor } from '../../components/RingSettingsEditor';
import { Slider } from '../../components/Slider';
import { TimeCarousel } from '../../components/TimeCarousel';
import {
  eventDraftOf,
  eventEnd,
  formatDuration,
  formatTime,
  newEventDraft,
  validateEvent,
  type EventDraft,
} from '../../core/drafts';
import { fromNow, when } from '../../core/format';
import type { LocalDate } from '../../core/localDate';
import { outlook } from '../../core/nextFire';
import { canFire } from '../../core/recurrence';
import { deleteEvent, getEvent, saveEvent } from '../../db/repository';
import { EVENT_COLORS } from '../../theme';

/** Duração em passos de 15 min, até 12 h (cobre todas as opções que existiam antes). */
const DURATION_RANGE = { min: 15, max: 12 * 60, step: 15 } as const;

export default function EventEditorScreen() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: LocalDate }>();
  const isNew = id === 'new';
  const theme = useTheme();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [draft, setDraft] = useState<EventDraft>(() => {
    const existing = isNew ? null : getEvent(Number(id));
    return existing ? eventDraftOf(existing.event, existing.alarm, existing.rings) : newEventDraft(date);
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<EventDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const end = eventEnd(draft.start, draft.durationMin);
  const hasAlarm = draft.startAlarm || draft.endAlarm;

  const next = useMemo(() => {
    if (!canFire(draft.recurrence)) return null;
    return outlook([{ ...draft.start, dayOffset: 0 }], draft.recurrence, new Date(), null).next;
  }, [draft.start, draft.recurrence]);

  const save = () => {
    const problems = validateEvent(draft);
    setErrors(problems);
    // Os erros ficam no fim da tela, longe do disquete no cabeçalho: rola até eles.
    if (problems.length > 0) {
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
      return;
    }
    try {
      saveEvent(draft);
    } catch (e) {
      // Nada foi gravado (é uma transação só): o rascunho continua na tela para tentar de novo.
      setErrors([`Não consegui salvar: ${e instanceof Error ? e.message : String(e)}`]);
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
      return;
    }
    leaveEditor('/agenda');
  };

  return (
    <>
      <Stack.Screen
        options={{
          ...editorHeader('/agenda'),
          title: isNew ? 'Novo evento' : 'Sem título',
          headerTitle: () => (
            <HeaderNameInput
              value={draft.title}
              onChange={(title) => set({ title })}
              placeholder={isNew ? 'Novo evento' : 'Sem título'}
              label="Título do evento"
            />
          ),
          headerRight: () => <HeaderSave onPress={save} />,
        }}
      />
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {hasAlarm && !HoraNative.canRing && Platform.OS !== 'web' ? (
          <Banner visible icon="info-outline">
            Este build do app não tem o motor de alarme: o evento fica salvo, mas o despertador não toca.
          </Banner>
        ) : null}

        <TimeCarousel times={[draft.start]} onChange={([start]) => start && set({ start })} max={1} />
        <Text variant="titleMedium" style={[styles.until, { color: theme.colors.onSurfaceVariant }]}>
          até {formatTime(end)}
          {end.dayOffset > 0 ? ' do dia seguinte' : ''}
        </Text>

        <Section title="Duração" value={formatDuration(draft.durationMin)}>
          <Slider
            value={draft.durationMin}
            min={DURATION_RANGE.min}
            max={DURATION_RANGE.max}
            step={DURATION_RANGE.step}
            onChange={(durationMin) => set({ durationMin })}
            accessibilityLabel="Duração"
          />
        </Section>

        <Section title="Repetição">
          <RecurrenceField
            value={draft.recurrence}
            onChange={(recurrence) => set({ recurrence })}
            caption={next ? `Próxima vez ${when(next.at)} · ${fromNow(next.at)}` : 'Não acontece assim'}
            captionIsError={!next}
          />
        </Section>

        <Section title="Pasta">
          <FolderPicker value={draft.folderId} onChange={(folderId) => set({ folderId })} />
        </Section>

        <Divider style={styles.divider} />
        <Section title="Despertador">
          <View style={styles.tiles}>
            <ToggleTile
              label={`Início · ${formatTime(draft.start)}`}
              icon="play-circle-outline"
              selected={draft.startAlarm}
              onPress={() => set({ startAlarm: !draft.startAlarm })}
            />
            <ToggleTile
              label={`Fim · ${formatTime(end)}`}
              icon="stop-circle"
              selected={draft.endAlarm}
              onPress={() => set({ endAlarm: !draft.endAlarm })}
            />
          </View>
        </Section>
        {hasAlarm ? (
          <RingSettingsEditor value={draft.ringSettings} onChange={(ringSettings) => set({ ringSettings })} />
        ) : null}

        <Divider style={styles.divider} />
        <Section title="Cor">
          <View style={styles.colors}>
            {[null, ...EVENT_COLORS].map((color) => (
              <Pressable
                key={color ?? 'default'}
                accessibilityLabel={color ?? 'Cor padrão'}
                onPress={() => set({ color })}
                style={[
                  styles.swatch,
                  { backgroundColor: color ?? theme.colors.primaryContainer },
                  draft.color === color && { borderColor: theme.colors.onSurface, borderWidth: 3 },
                ]}
              />
            ))}
          </View>
        </Section>

        <Section title="Notas">
          <TextInput mode="outlined" multiline value={draft.notes} onChangeText={(notes) => set({ notes })} />
        </Section>

        {errors.map((e) => (
          <HelperText key={e} type="error" visible style={styles.error}>
            {e}
          </HelperText>
        ))}

        {!isNew ? <DeleteButton label="Excluir evento" onPress={() => setConfirmDelete(true)} /> : null}
      </ScrollView>

      <Portal>
        <Dialog visible={confirmDelete} onDismiss={() => setConfirmDelete(false)}>
          <Dialog.Title>Excluir evento?</Dialog.Title>
          <Dialog.Content>
            <Text>O evento e o despertador dele somem da agenda e da lista.</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirmDelete(false)}>Cancelar</Button>
            <Button
              onPress={() => {
                setConfirmDelete(false);
                deleteEvent(Number(id));
                leaveEditor('/agenda');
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
  until: { textAlign: 'center', marginTop: -4 },
  divider: { marginVertical: 8 },
  tiles: { flexDirection: 'row', gap: 12 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderColor: 'transparent', borderWidth: 3 },
  error: { paddingHorizontal: 16 },
});
