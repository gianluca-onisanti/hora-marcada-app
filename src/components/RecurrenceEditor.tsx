import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, Icon, IconButton, Modal, Portal, Text, TouchableRipple, useTheme } from 'react-native-paper';

import type { RepeatKind } from '../db/schema';
import { longDate } from '../core/format';
import { type DayOfWeek, today } from '../core/localDate';
import { canFire, DayMask, describe, MonthDayMask, OrdinalMask, type Recurrence } from '../core/recurrence';
import { DateField } from './fields';

const KINDS: readonly RepeatKind[] = ['WEEKLY', 'WEEK_INTERVAL', 'MONTHLY_ORDINAL', 'MONTHLY_DAYS', 'ONCE'];

const KIND_LABELS: Record<RepeatKind, string> = {
  WEEKLY: 'Semanal',
  WEEK_INTERVAL: 'A cada N semanas',
  MONTHLY_ORDINAL: 'Semana do mês',
  MONTHLY_DAYS: 'Dias do mês',
  ONCE: 'Data única',
};

const KIND_ICONS: Record<RepeatKind, string> = {
  WEEKLY: 'repeat',
  WEEK_INTERVAL: 'date-range',
  MONTHLY_ORDINAL: 'view-week',
  MONTHLY_DAYS: 'calendar-month',
  ONCE: 'event',
};

const DAYS: DayOfWeek[] = [1, 2, 3, 4, 5, 6, 7];
const DAY_LETTERS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] as const;
const DAY_NAMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'] as const;

const usesWeekdays = (kind: RepeatKind) => kind !== 'MONTHLY_DAYS' && kind !== 'ONCE';

function withKind(value: Recurrence, repeatKind: RepeatKind): Recurrence {
  // Data única e "a cada N semanas" precisam de uma data; sem ela, hoje.
  const needsAnchor = repeatKind === 'ONCE' || repeatKind === 'WEEK_INTERVAL';
  return { ...value, repeatKind, anchorDate: needsAnchor ? (value.anchorDate ?? today()) : value.anchorDate };
}

/**
 * Resumo da repetição, que abre o editor num modal ao ser tocado (editores de
 * despertador e de evento). `caption` vai embaixo do título: o próximo toque, por exemplo.
 */
export function RecurrenceField({
  value,
  onChange,
  caption,
  captionIsError,
}: {
  value: Recurrence;
  onChange: (value: Recurrence) => void;
  caption?: string;
  captionIsError?: boolean;
}) {
  const theme = useTheme();
  const [editing, setEditing] = useState<Recurrence | null>(null);
  const title = value.repeatKind === 'ONCE' && value.anchorDate ? longDate(value.anchorDate) : describe(value);

  return (
    <>
      <TouchableRipple
        onPress={() => setEditing(value)}
        borderless
        accessibilityRole="button"
        accessibilityHint="Abre as opções de repetição"
        style={[styles.card, { backgroundColor: theme.colors.elevation.level2 }]}
      >
        <View style={styles.cardContent}>
          <View style={styles.cardHeader}>
            <Icon source={KIND_ICONS[value.repeatKind]} size={22} color={theme.colors.primary} />
            <View style={styles.cardText}>
              <Text variant="titleMedium">{title}</Text>
              {caption ? (
                <Text
                  variant="bodySmall"
                  style={{ color: captionIsError ? theme.colors.error : theme.colors.onSurfaceVariant }}
                >
                  {caption}
                </Text>
              ) : null}
            </View>
            <Icon source="chevron-right" size={22} color={theme.colors.onSurfaceVariant} />
          </View>
          {usesWeekdays(value.repeatKind) ? <WeekdayDots mask={value.daysMask} /> : null}
        </View>
      </TouchableRipple>

      {editing ? (
        <Portal>
          <Modal
            visible
            onDismiss={() => setEditing(null)}
            contentContainerStyle={[styles.modal, { backgroundColor: theme.colors.surface }]}
          >
            <Text variant="titleLarge" style={styles.modalTitle}>
              Repetição
            </Text>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.modalBody}>
              <View>
                {KINDS.map((kind) => (
                  <KindRow
                    key={kind}
                    kind={kind}
                    selected={editing.repeatKind === kind}
                    onPress={() => setEditing(withKind(editing, kind))}
                  />
                ))}
              </View>
              <RecurrenceDetails value={editing} onChange={setEditing} />
            </ScrollView>
            <View style={styles.actions}>
              <Button onPress={() => setEditing(null)}>Cancelar</Button>
              <Button
                mode="contained"
                disabled={!canFire(editing)}
                onPress={() => {
                  onChange(editing);
                  setEditing(null);
                }}
              >
                OK
              </Button>
            </View>
          </Modal>
        </Portal>
      ) : null}
    </>
  );
}

function KindRow({ kind, selected, onPress }: { kind: RepeatKind; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  const color = selected ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant;
  return (
    <TouchableRipple
      onPress={onPress}
      borderless
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={[styles.kindRow, selected && { backgroundColor: theme.colors.secondaryContainer }]}
    >
      <View style={styles.kindContent}>
        <Icon source={KIND_ICONS[kind]} size={20} color={selected ? theme.colors.primary : color} />
        <Text variant="bodyLarge" style={[styles.kindLabel, { color: selected ? theme.colors.onSurface : color }]}>
          {KIND_LABELS[kind]}
        </Text>
        {selected ? <Icon source="check" size={20} color={theme.colors.primary} /> : null}
      </View>
    </TouchableRipple>
  );
}

/** Os detalhes de cada tipo de repetição (dias, semanas, data). */
function RecurrenceDetails({ value, onChange }: { value: Recurrence; onChange: (value: Recurrence) => void }) {
  const set = (patch: Partial<Recurrence>) => onChange({ ...value, ...patch });

  return (
    <View style={styles.root}>
      {usesWeekdays(value.repeatKind) ? (
        <View style={styles.circleRow}>
          {DAYS.map((day) => (
            <Circle
              key={day}
              label={DAY_LETTERS[day - 1]}
              accessibilityLabel={DAY_NAMES[day - 1]}
              selected={DayMask.contains(value.daysMask, day)}
              onPress={() => set({ daysMask: DayMask.toggle(value.daysMask, day) })}
            />
          ))}
        </View>
      ) : null}

      {value.repeatKind === 'WEEKLY' ? (
        <View style={styles.presets}>
          {(
            [
              [DayMask.EVERY_DAY, 'Todo dia'],
              [DayMask.WEEKDAYS, 'Seg–Sex'],
              [DayMask.WEEKEND, 'Fim de semana'],
            ] as const
          ).map(([mask, label]) => (
            <Chip
              key={label}
              compact
              selected={value.daysMask === mask}
              showSelectedCheck={false}
              showSelectedOverlay
              onPress={() => set({ daysMask: mask })}
            >
              {label}
            </Chip>
          ))}
        </View>
      ) : null}

      {value.repeatKind === 'WEEK_INTERVAL' ? (
        <>
          <View style={styles.stepper}>
            <IconButton
              icon="remove"
              mode="outlined"
              disabled={value.intervalWeeks <= 2}
              onPress={() => set({ intervalWeeks: value.intervalWeeks - 1 })}
            />
            <Text variant="titleMedium">A cada {value.intervalWeeks} semanas</Text>
            <IconButton
              icon="add"
              mode="outlined"
              disabled={value.intervalWeeks >= 8}
              onPress={() => set({ intervalWeeks: value.intervalWeeks + 1 })}
            />
          </View>
          <DateField
            label="Contando a partir da semana de"
            value={value.anchorDate}
            onChange={(anchorDate) => set({ anchorDate })}
          />
        </>
      ) : null}

      {value.repeatKind === 'MONTHLY_ORDINAL' ? (
        <View style={styles.circleRow}>
          {OrdinalMask.LABELS.map((label, index) => (
            <Circle
              key={label}
              label={label}
              selected={OrdinalMask.contains(value.ordinalMask, index)}
              onPress={() => set({ ordinalMask: OrdinalMask.toggle(value.ordinalMask, index) })}
            />
          ))}
          <Circle
            label="Últ."
            accessibilityLabel="Última"
            selected={OrdinalMask.hasLast(value.ordinalMask)}
            onPress={() => set({ ordinalMask: OrdinalMask.toggleLast(value.ordinalMask) })}
          />
        </View>
      ) : null}

      {value.repeatKind === 'MONTHLY_DAYS' ? (
        <View style={styles.monthGrid}>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
            <View key={day} style={styles.monthCell}>
              <Circle
                label={String(day)}
                size={36}
                selected={MonthDayMask.contains(value.monthDaysMask, day)}
                onPress={() => set({ monthDaysMask: MonthDayMask.toggle(value.monthDaysMask, day) })}
              />
            </View>
          ))}
          <View style={styles.lastDay}>
            <Chip
              compact
              selected={MonthDayMask.hasLastDay(value.monthDaysMask)}
              showSelectedCheck={false}
              showSelectedOverlay
              onPress={() => set({ monthDaysMask: MonthDayMask.toggleLastDay(value.monthDaysMask) })}
            >
              Último dia
            </Chip>
          </View>
        </View>
      ) : null}

      {value.repeatKind === 'ONCE' ? (
        <DateField label="Data" value={value.anchorDate} onChange={(anchorDate) => set({ anchorDate })} />
      ) : null}
    </View>
  );
}

/** Um botão redondo que liga e desliga: dia da semana, dia do mês, semana do mês. */
function Circle({
  label,
  selected,
  onPress,
  size = 40,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  size?: number;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <TouchableRipple
      onPress={onPress}
      borderless
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: selected }}
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2 },
        selected
          ? { backgroundColor: theme.colors.primary }
          : { borderWidth: 1, borderColor: theme.colors.outlineVariant },
      ]}
    >
      <Text
        variant="labelLarge"
        style={{ color: selected ? theme.colors.onPrimary : theme.colors.onSurfaceVariant }}
      >
        {label}
      </Text>
    </TouchableRipple>
  );
}

/** Os sete dias, só para ver: marcados em cor, os outros apagados. */
function WeekdayDots({ mask }: { mask: number }) {
  const theme = useTheme();
  return (
    <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {DAYS.map((day) => {
        const on = DayMask.contains(mask, day);
        return (
          <View
            key={day}
            style={[styles.dot, { backgroundColor: on ? theme.colors.primary : 'transparent' }]}
          >
            <Text
              variant="labelMedium"
              style={{ color: on ? theme.colors.onPrimary : theme.colors.onSurfaceDisabled }}
            >
              {DAY_LETTERS[day - 1]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 16 },
  circleRow: { flexDirection: 'row', justifyContent: 'space-between' },
  circle: { alignItems: 'center', justifyContent: 'center' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 },
  monthCell: { width: `${100 / 7}%`, alignItems: 'center' },
  lastDay: { flexGrow: 1, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 4 },

  card: { borderRadius: 20, overflow: 'hidden' },
  cardContent: { padding: 16, gap: 14 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cardText: { flex: 1, gap: 2 },
  dots: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },

  modal: { margin: 16, borderRadius: 28, paddingVertical: 20, maxHeight: '90%' },
  modalTitle: { paddingHorizontal: 24, paddingBottom: 8 },
  scroll: { flexGrow: 0 },
  modalBody: { paddingHorizontal: 16, gap: 20, paddingBottom: 4 },
  kindRow: { borderRadius: 14, overflow: 'hidden' },
  kindContent: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingVertical: 11 },
  kindLabel: { flex: 1 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingHorizontal: 20, paddingTop: 12 },
});
