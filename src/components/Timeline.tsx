import { MaterialIcons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import type { AgendaItem } from '../core/agendaProjection';
import { clock, weekdayShort } from '../core/format';
import { atTime, dayOfMonth, toLocalDate, type LocalDate } from '../core/localDate';
import { DAY_MINUTES, layoutDay, type PlacedItem } from '../core/timelineLayout';
import { palette } from '../theme';

const GUTTER = 44;
const HOURS = Array.from({ length: 24 }, (_, h) => h);

type Props = {
  days: LocalDate[];
  items: AgendaItem[];
  now: Date;
  onPressItem: (item: AgendaItem) => void;
  onPressDay?: (day: LocalDate) => void;
};

/** A grade de horas de um ou mais dias, com os itens da agenda por cima. */
export function Timeline({ days, items, now, onPressItem, onPressDay }: Props) {
  const theme = useTheme();
  const compact = days.length > 1;
  const hourHeight = compact ? 44 : 60;
  const pxPerMinute = hourHeight / 60;
  // Altura mínima, em minutos, para o título caber: 22 px.
  const minSpan = Math.ceil(22 / pxPerMinute);
  const scroll = useRef<ScrollViewInstance>(null);

  const columns = useMemo(
    () => days.map((day) => ({ day, placed: layoutDay(day, items, minSpan) })),
    [days, items, minSpan],
  );

  const todayDate = toLocalDate(now);
  const nowMinutes = (now.getTime() - atTime(todayDate, 0, 0).getTime()) / 60_000;

  // Abre perto da hora atual (ou às 7h), em vez da meia-noite.
  const showsToday = days.includes(todayDate);
  useEffect(() => {
    const hour = showsToday ? Math.max(0, now.getHours() - 1) : 7;
    const timer = setTimeout(() => scroll.current?.scrollTo({ y: hour * hourHeight, animated: false }), 0);
    return () => clearTimeout(timer);
    // Só quando muda o que está na tela, não a cada minuto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.join(','), hourHeight]);

  return (
    <View style={styles.root}>
      {compact ? (
        <View style={[styles.weekHeader, { borderColor: theme.colors.surfaceVariant }]}>
          <View style={{ width: GUTTER }} />
          {days.map((day) => {
            const isToday = day === todayDate;
            return (
              <Pressable key={day} style={styles.weekHeaderDay} onPress={() => onPressDay?.(day)}>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  {weekdayShort(day)}
                </Text>
                <View style={[styles.dayNumber, isToday && { backgroundColor: theme.colors.primary }]}>
                  <Text variant="titleSmall" style={isToday ? { color: theme.colors.onPrimary } : undefined}>
                    {dayOfMonth(day)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <ScrollView ref={scroll} contentContainerStyle={{ height: 24 * hourHeight + 16 }}>
        <View style={styles.grid}>
          <View style={{ width: GUTTER }}>
            {HOURS.map((h) => (
              <Text
                key={h}
                variant="labelSmall"
                style={[styles.hourLabel, { top: h * hourHeight - 7, color: theme.colors.onSurfaceVariant }]}
              >
                {h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}
              </Text>
            ))}
          </View>

          {columns.map(({ day, placed }) => (
            <View key={day} style={[styles.dayColumn, compact && { borderLeftColor: theme.colors.surfaceVariant, borderLeftWidth: StyleSheet.hairlineWidth }]}>
              {HOURS.map((h) => (
                <View
                  key={h}
                  style={[styles.hourLine, { top: h * hourHeight, borderColor: theme.colors.surfaceVariant }]}
                />
              ))}
              {placed.map((p) => (
                <TimelineItem
                  key={p.item.key}
                  placed={p}
                  pxPerMinute={pxPerMinute}
                  compact={compact}
                  onPress={() => onPressItem(p.item)}
                />
              ))}
              {day === todayDate && nowMinutes >= 0 && nowMinutes <= DAY_MINUTES ? (
                <View style={[styles.nowLine, { top: nowMinutes * pxPerMinute, backgroundColor: palette.amber }]}>
                  <View style={[styles.nowDot, { backgroundColor: palette.amber }]} />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function TimelineItem({
  placed,
  pxPerMinute,
  compact,
  onPress,
}: {
  placed: PlacedItem;
  pxPerMinute: number;
  compact: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { item, top, bottom, column, columns } = placed;
  const position = {
    top: top * pxPerMinute,
    height: Math.max(20, (bottom - top) * pxPerMinute - 2),
    left: `${(column / columns) * 100}%` as const,
    width: `${100 / columns}%` as const,
  };

  if (item.kind === 'marker') {
    const faded = !item.enabled || item.skipped;
    return (
      <Pressable onPress={onPress} style={[styles.itemBox, position, { height: 22 }]}>
        <View style={[styles.marker, { borderColor: theme.colors.secondary, opacity: faded ? 0.45 : 1 }]}>
          <MaterialIcons name={item.skipped ? 'volume-off' : 'volume-up'} size={14} color={theme.colors.secondary} />
          <Text variant="labelSmall" numberOfLines={1} style={[styles.shrink, item.skipped && styles.strike]}>
            {compact ? item.title : `${clock(item.at)} ${item.title}`}
          </Text>
        </View>
      </Pressable>
    );
  }

  const isEvent = item.source === 'event';
  const background = isEvent ? (item.color ?? theme.colors.primaryContainer) : theme.colors.secondaryContainer;
  const faded = item.source === 'alarm' && (!item.enabled || item.skipped);
  const tall = position.height >= 38;
  // Cores de evento são claras: texto escuro nelas; nos fundos do tema, a cor 'on' dele.
  const ink = isEvent
    ? item.color
      ? palette.inkBase
      : theme.colors.onPrimaryContainer
    : theme.colors.onSecondaryContainer;

  return (
    <Pressable onPress={onPress} style={[styles.itemBox, position]}>
      <View
        style={[
          styles.block,
          { backgroundColor: background, opacity: faded ? 0.45 : 1 },
          !isEvent && { borderLeftColor: theme.colors.secondary, borderLeftWidth: 3 },
        ]}
      >
        <View style={styles.blockTitle}>
          {!isEvent ? <MaterialIcons name="volume-up" size={12} color={ink} /> : null}
          {isEvent && item.startAlarm ? <MaterialIcons name="notifications-active" size={12} color={ink} /> : null}
          <Text variant="labelMedium" numberOfLines={tall ? 2 : 1} style={[styles.shrink, { color: ink }]}>
            {item.title}
          </Text>
        </View>
        {tall && !compact ? (
          <Text variant="labelSmall" style={{ color: ink }}>
            {clock(item.start)}–{clock(item.end)}
          </Text>
        ) : null}
        {isEvent && item.endAlarm ? (
          <MaterialIcons name="notifications-active" size={12} color={ink} style={styles.endBell} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  weekHeader: { flexDirection: 'row', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  weekHeaderDay: { flex: 1, alignItems: 'center', gap: 2 },
  dayNumber: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flex: 1, paddingTop: 8 },
  hourLabel: { position: 'absolute', right: 6, fontSize: 10 },
  dayColumn: { flex: 1, position: 'relative' },
  hourLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  nowLine: { position: 'absolute', left: 0, right: 0, height: 2 },
  nowDot: { position: 'absolute', left: -4, top: -3, width: 8, height: 8, borderRadius: 4 },
  itemBox: { position: 'absolute', paddingHorizontal: 1 },
  marker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 6,
    height: 22,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  block: { flex: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 3, overflow: 'hidden' },
  blockTitle: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  endBell: { position: 'absolute', right: 4, bottom: 3 },
  shrink: { flexShrink: 1 },
  strike: { textDecorationLine: 'line-through' },
});
