import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, SectionList, StyleSheet, View } from 'react-native';
import { Banner, Button, Card, Dialog, FAB, Icon, Portal, Switch, Text, useTheme } from 'react-native-paper';

import HoraNative, { type Snooze } from '../../../modules/hora-native';
import { EmptyState } from '../../components/EmptyState';
import { RingTimes } from '../../components/RingTimes';
import { UNTITLED_ALARM, type AlarmWithRings } from '../../core/agendaProjection';
import { clock, fromNow, when } from '../../core/format';
import { outlook, type FireOutlook } from '../../core/nextFire';
import { describe as describeRecurrence, recurrenceOf } from '../../core/recurrence';
import { setAlarmEnabled, setSkipNext, useAlarms, useEvents, useFolders } from '../../db/repository';
import type { CalendarEvent } from '../../db/schema';
import { cancelSnooze, useSnoozes } from '../../engine/engine';
import { useMissingSounds } from '../../hooks/useMissingSounds';
import { useNow } from '../../hooks/useNow';
import { healthItems, useSystemChecks } from '../../hooks/useSystemHealth';
import { palette } from '../../theme';

type Row = {
  alarm: AlarmWithRings;
  event: CalendarEvent | null;
  outlook: FireOutlook;
  snooze: Snooze | null;
  soundMissing: boolean;
};

export default function AlarmsScreen() {
  const alarms = useAlarms();
  const events = useEvents();
  const folders = useFolders();
  const now = useNow();
  const [turningOff, setTurningOff] = useState<Row | null>(null);
  const snoozes = useSnoozes();
  const missing = useMissingSounds(alarms.filter((a) => !a.soundIsSystem).map((a) => a.soundUri));
  const [checks] = useSystemChecks();
  const problems = checks ? healthItems(checks).filter((i) => i.critical && !i.ok) : [];

  const sections = useMemo(() => {
    const eventsById = new Map(events.map((e) => [e.id, e]));
    const rows: Row[] = alarms.map((alarm) => ({
      alarm,
      event: alarm.eventId !== null ? (eventsById.get(alarm.eventId) ?? null) : null,
      outlook: outlook(alarm.rings, recurrenceOf(alarm), now, alarm.skipNextFireAt),
      snooze: snoozes.get(alarm.id) ?? null,
      soundMissing: !alarm.soundIsSystem && !!alarm.soundUri && missing.has(alarm.soundUri),
    }));
    const firstRing = (r: Row) => (r.alarm.rings[0] ? r.alarm.rings[0].hour * 60 + r.alarm.rings[0].minute : 0);
    const byTime = (a: Row, b: Row) => firstRing(a) - firstRing(b);

    // Evento não tem seção à parte: ele fica na pasta dele, junto dos despertadores.
    const folderOf = (r: Row) => (r.event ? r.event.folderId : r.alarm.folderId);
    const result = [
      { key: 'none', title: folders.length > 0 ? 'Sem pasta' : '', data: rows.filter((r) => folderOf(r) === null) },
      ...folders.map((f) => ({ key: `f${f.id}`, title: f.name, data: rows.filter((r) => folderOf(r) === f.id) })),
    ];
    return result.map((s) => ({ ...s, data: [...s.data].sort(byTime) })).filter((s) => s.data.length > 0);
  }, [alarms, events, folders, now, snoozes, missing]);

  const onToggle = (row: Row, on: boolean) => {
    if (on) return setAlarmEnabled(row.alarm.id, true);
    // Data única não tem "só a próxima": pular a única ativação é o mesmo que desligar.
    if (row.alarm.repeatKind === 'ONCE' || !row.outlook.next) return setAlarmEnabled(row.alarm.id, false);
    setTurningOff(row);
  };

  return (
    <View style={styles.root}>
      {/* Na web (só para olhar as telas) o motor nunca existe: o aviso só atrapalha. */}
      {!HoraNative.canRing && Platform.OS !== 'web' && alarms.length > 0 ? (
        <Banner visible icon="info-outline">
          Este build do app não tem o motor de alarme: os despertadores ficam salvos, mas não tocam. Instale o APK
          mais recente.
        </Banner>
      ) : null}
      {HoraNative.canRing && problems.length > 0 ? (
        <Banner
          visible
          icon="warning-amber"
          actions={[{ label: 'Resolver', onPress: () => router.push('/settings') }]}
        >
          {problems.length === 1
            ? `Os despertadores podem não tocar direito: ${problems[0].title.toLowerCase()}.`
            : `Os despertadores podem não tocar direito: ${problems.length} ajustes do aparelho pendentes.`}
        </Banner>
      ) : null}

      {sections.length === 0 ? (
        <EmptyState
          icon="alarm-add"
          title="Nenhum despertador ainda"
          body="Crie um despertador com até três horários no dia. Ele aparece também na agenda."
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(row) => String(row.alarm.id)}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) =>
            section.title ? (
              <Text variant="labelLarge" style={styles.sectionTitle}>
                {section.title}
              </Text>
            ) : null
          }
          renderItem={({ item }) => <AlarmCard row={item} now={now} onToggle={(on) => onToggle(item, on)} />}
        />
      )}

      <FAB icon="alarm-add" accessibilityLabel="Novo despertador" style={styles.fab} onPress={() => router.push('/alarm/new')} />

      <Portal>
        <Dialog visible={turningOff !== null} onDismiss={() => setTurningOff(null)}>
          <Dialog.Title>Desligar</Dialog.Title>
          <Dialog.Content>
            <Text>Só o próximo toque, ou até você religar?</Text>
          </Dialog.Content>
          <Dialog.Actions style={styles.dialogActions}>
            <Button
              onPress={() => {
                const next = turningOff?.outlook.next;
                if (turningOff && next) setSkipNext(turningOff.alarm.id, next.at.getTime());
                setTurningOff(null);
              }}
            >
              {turningOff?.outlook.next ? `Só a próxima (${when(turningOff.outlook.next.at, now)})` : 'Só a próxima'}
            </Button>
            <Button
              onPress={() => {
                if (turningOff) setAlarmEnabled(turningOff.alarm.id, false);
                setTurningOff(null);
              }}
            >
              Desligar totalmente
            </Button>
            <Button onPress={() => setTurningOff(null)}>Cancelar</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

function AlarmCard({ row, now, onToggle }: { row: Row; now: Date; onToggle: (on: boolean) => void }) {
  const theme = useTheme();
  const { alarm, event, outlook: o } = row;
  const muted = !alarm.enabled;
  const title = event ? event.title : alarm.label.trim() || UNTITLED_ALARM;
  // O brilho vai no toque que vai acontecer de fato: desligado ou sem próximo, nenhum.
  const nextIndex = alarm.enabled && o.next ? o.next.ringIndex : null;

  const open = () =>
    event
      ? router.push({ pathname: '/event/[id]', params: { id: String(event.id) } })
      : router.push({ pathname: '/alarm/[id]', params: { id: String(alarm.id) } });

  return (
    <Card mode="contained" style={[styles.card, muted && styles.muted]} onPress={open}>
      {event ? (
        <View style={styles.eventIcon} pointerEvents="none">
          <Icon source="event" size={16} color={theme.colors.primary} />
        </View>
      ) : null}
      <Card.Content style={styles.cardContent}>
        <View style={styles.cardTop}>
          <View style={styles.cardMain}>
            <Text
              numberOfLines={1}
              style={[styles.name, { color: theme.colors.onSurfaceVariant }, event && styles.nameBesideIcon]}
            >
              {title}
            </Text>
            <View style={styles.times}>
              <RingTimes rings={alarm.rings} nextIndex={nextIndex} event={event !== null} />
            </View>
          </View>
          {/* O toque no switch não pode chegar no card, senão abre o editor junto. */}
          <Pressable
            onPress={() => onToggle(!alarm.enabled)}
            style={styles.switchHit}
            accessibilityRole="switch"
            accessibilityState={{ checked: alarm.enabled }}
            accessibilityLabel={title}
          >
            <View pointerEvents="none">
              <Switch value={alarm.enabled} />
            </View>
          </Pressable>
        </View>
        {/* Na largura toda do card: ao lado do switch a linha quebrava no meio. */}
        <StatusLine
          recurrence={describeRecurrence(recurrenceOf(alarm))}
          alarm={alarm}
          outlook={o}
          snooze={row.snooze}
          now={now}
        />
        {row.soundMissing ? (
          <Text variant="bodySmall" style={{ color: palette.amber }}>
            Áudio não encontrado · vai tocar o som padrão
          </Text>
        ) : null}
      </Card.Content>
    </Card>
  );
}

type Status = { text: string; color: string; action?: { label: string; onPress: () => void } };

/** Os dias em que toca e o estado do próximo toque, na mesma linha, separados por um "•". */
function StatusLine({
  recurrence,
  alarm,
  outlook: o,
  snooze,
  now,
}: {
  recurrence: string;
  alarm: AlarmWithRings;
  outlook: FireOutlook;
  snooze: Snooze | null;
  now: Date;
}) {
  const theme = useTheme();
  const status = statusOf(alarm, o, snooze, now, theme.colors);
  return (
    <View style={styles.statusRow}>
      <Text variant="bodySmall" style={[styles.shrink, { color: theme.colors.onSurfaceVariant }]}>
        {recurrence}
        <Text style={styles.bullet}>{'  •  '}</Text>
        <Text style={{ color: status.color }}>{status.text}</Text>
      </Text>
      {status.action ? (
        <Button compact onPress={status.action.onPress}>
          {status.action.label}
        </Button>
      ) : null}
    </View>
  );
}

function statusOf(
  alarm: AlarmWithRings,
  o: FireOutlook,
  snooze: Snooze | null,
  now: Date,
  colors: { onSurfaceVariant: string; tertiary: string; primary: string },
): Status {
  if (snooze && snooze.until > now.getTime()) {
    return {
      text: `Soneca até ${clock(new Date(snooze.until))} (${snooze.snoozesUsed} de ${alarm.maxSnoozes})`,
      color: palette.amber,
      action: { label: 'Cancelar', onPress: () => cancelSnooze(alarm.id) },
    };
  }
  if (!alarm.enabled) return { text: 'Desligado', color: colors.onSurfaceVariant };
  if (o.skipped) {
    return {
      text: `Pulando ${when(o.skipped.at, now)}${o.next ? ` · volta ${when(o.next.at, now)}` : ''}`,
      color: palette.mint,
      action: { label: 'Desfazer', onPress: () => setSkipNext(alarm.id, null) },
    };
  }
  if (!o.next) return { text: 'Não vai mais tocar', color: colors.tertiary };
  return { text: `Toca ${when(o.next.at, now)} (${fromNow(o.next.at, now)})`, color: colors.primary };
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: 12, paddingBottom: 96, gap: 8 },
  sectionTitle: { marginTop: 12, marginBottom: 4, marginHorizontal: 4, opacity: 0.8 },
  card: { marginBottom: 8 },
  muted: { opacity: 0.55 },
  cardContent: { gap: 2, paddingTop: 14, paddingBottom: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardMain: { flex: 1, gap: 2 },
  name: { fontSize: 13, lineHeight: 18, fontWeight: '500', letterSpacing: 0.3 },
  nameBesideIcon: { paddingRight: 20 },
  eventIcon: { position: 'absolute', top: 12, right: 14, opacity: 0.8 },
  times: { marginTop: 2, marginBottom: 6 },
  // Área de toque maior que o switch, sem mexer no layout (o hitSlop não vale na web).
  switchHit: { padding: 12, margin: -12 },
  shrink: { flexShrink: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  bullet: { opacity: 0.6 },
  fab: { position: 'absolute', right: 16, bottom: 16, borderRadius: 28 },
  dialogActions: { flexDirection: 'column', alignItems: 'flex-end' },
});
