import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, FAB, IconButton, SegmentedButtons, Text } from 'react-native-paper';

import { Timeline } from '../../components/Timeline';
import { projectAgenda, type AgendaItem } from '../../core/agendaProjection';
import { longDate, shortDate } from '../../core/format';
import { addDays, mondayOf, toLocalDate, type LocalDate } from '../../core/localDate';
import { useAlarms, useEvents } from '../../db/repository';
import { useNow } from '../../hooks/useNow';

type Mode = 'day' | 'week';

export default function AgendaScreen() {
  const now = useNow(60_000);
  const todayDate = toLocalDate(now);
  // Diária por padrão; a semanal é alternativa.
  const [mode, setMode] = useState<Mode>('day');
  const [day, setDay] = useState<LocalDate>(todayDate);
  const alarms = useAlarms();
  const events = useEvents();

  const days = useMemo(() => {
    if (mode === 'day') return [day];
    const monday = mondayOf(day);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [mode, day]);

  const items = useMemo(
    () => projectAgenda(days[0], days[days.length - 1], alarms, events),
    [days, alarms, events],
  );

  const step = mode === 'day' ? 1 : 7;
  const title =
    mode === 'day'
      ? longDate(day)
      : `${shortDate(days[0]).split(', ')[1]} – ${shortDate(days[6]).split(', ')[1]}`;
  const showingToday = days.includes(todayDate);

  const open = (item: AgendaItem) => {
    if (item.source === 'event') {
      router.push({ pathname: '/event/[id]', params: { id: String(item.eventId) } });
    } else {
      router.push({ pathname: '/alarm/[id]', params: { id: String(item.alarmId) } });
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <SegmentedButtons
          style={styles.toggle}
          density="small"
          value={mode}
          onValueChange={(v) => setMode(v as Mode)}
          buttons={[
            { value: 'day', label: 'Dia', icon: 'view-day' },
            { value: 'week', label: 'Semana', icon: 'view-week' },
          ]}
        />
        <View style={styles.nav}>
          <IconButton icon="chevron-left" accessibilityLabel="Anterior" onPress={() => setDay(addDays(day, -step))} />
          <Text variant="titleMedium" style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <IconButton icon="chevron-right" accessibilityLabel="Próximo" onPress={() => setDay(addDays(day, step))} />
          {!showingToday || day !== todayDate ? (
            <Button compact onPress={() => setDay(todayDate)}>
              Hoje
            </Button>
          ) : null}
        </View>
      </View>

      <Timeline
        days={days}
        items={items}
        now={now}
        onPressItem={open}
        onPressDay={(d) => {
          setDay(d);
          setMode('day');
        }}
      />

      <FAB
        // O calendar_add_on não existe na fonte desta versão: o calendar-plus (MCI) é o mesmo desenho.
        icon="calendar-plus"
        accessibilityLabel="Novo evento"
        style={styles.fab}
        onPress={() => router.push({ pathname: '/event/[id]', params: { id: 'new', date: day } })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  toolbar: { paddingHorizontal: 12, paddingTop: 8, gap: 4 },
  toggle: { alignSelf: 'stretch' },
  nav: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, textAlign: 'center' },
  fab: { position: 'absolute', right: 16, bottom: 16, borderRadius: 28 },
});
