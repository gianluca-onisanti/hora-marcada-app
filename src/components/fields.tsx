/** Peças de formulário reaproveitadas pelos editores de despertador e de evento. */
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, Icon, Text, TouchableRipple, useTheme } from 'react-native-paper';
import { DatePickerModal } from 'react-native-paper-dates';

import { atTime, toLocalDate, type LocalDate } from '../core/localDate';
import { longDate } from '../core/format';

export const LOCALE = 'pt';

export function Section({
  title,
  children,
  hint,
  value,
}: {
  title: string;
  children: ReactNode;
  hint?: string;
  /** O valor atual, à direita do título (ex.: o de um slider). */
  value?: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text variant="labelLarge" style={{ color: theme.colors.primary }}>
          {title}
        </Text>
        {value !== undefined ? <Text variant="titleSmall">{value}</Text> : null}
      </View>
      {children}
      {hint ? (
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Uma fileira de chips em que só um fica marcado. */
export function ChoiceChips<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label: (value: T) => string;
}) {
  return (
    <View style={styles.chips}>
      {options.map((option) => (
        <Chip
          key={String(option)}
          selected={option === value}
          showSelectedOverlay
          onPress={() => onChange(option)}
          compact
        >
          {label(option)}
        </Chip>
      ))}
    </View>
  );
}

/** Botão que liga e desliga, com ícone. Vários dividem uma linha (`flex: 1`). */
export function ToggleTile({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = selected ? theme.colors.onPrimaryContainer : theme.colors.onSurfaceVariant;
  return (
    <TouchableRipple
      onPress={onPress}
      borderless
      accessibilityRole="switch"
      accessibilityState={{ checked: selected }}
      style={[
        styles.tile,
        selected
          ? { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.primaryContainer }
          : { borderColor: theme.colors.outlineVariant },
      ]}
    >
      <View style={styles.tileContent}>
        <Icon source={icon} size={20} color={color} />
        <Text variant="labelLarge" style={{ color }}>
          {label}
        </Text>
      </View>
    </TouchableRipple>
  );
}

/** Uma data, que abre o calendário ao ser tocada. */
export function DateField({ value, onChange, label }: { value: LocalDate | null; onChange: (value: LocalDate) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  return (
    <>
      <TouchableRipple onPress={() => setOpen(true)} style={[styles.dateField, { borderColor: theme.colors.outline }]}>
        <View>
          <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {label}
          </Text>
          <Text variant="titleMedium">{value ? longDate(value) : 'Escolher data'}</Text>
        </View>
      </TouchableRipple>
      <DatePickerModal
        visible={open}
        mode="single"
        locale={LOCALE}
        date={value ? atTime(value, 12, 0) : undefined}
        label={label}
        saveLabel="OK"
        onDismiss={() => setOpen(false)}
        onConfirm={({ date }) => {
          setOpen(false);
          if (date) onChange(toLocalDate(date));
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flex: 1, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  tileContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  dateField: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12 },
});
