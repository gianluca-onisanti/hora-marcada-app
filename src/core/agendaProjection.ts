/**
 * O que a agenda mostra num intervalo de dias.
 *
 * Todo despertador aparece na agenda; nem todo evento tem despertador:
 * - despertador sem duração na agenda: um **marcador** por toque (ícone de som + título);
 * - despertador com duração: um **bloco** por toque, de `[toque, toque + duração]`;
 * - evento: um bloco. Se ele tem despertador, o despertador **não** gera item próprio;
 *   o bloco só ganha os sinos de início e/ou fim.
 *
 * Puro: recebe as linhas do banco e devolve itens já com instantes, ordenados.
 */
import type { Alarm, AlarmRing, CalendarEvent } from '../db/schema';
import { addDays, atTime, epochDay, type LocalDate } from './localDate';
import { matches, recurrenceOf } from './recurrence';

export type AlarmWithRings = Alarm & { rings: AlarmRing[] };

export type AgendaBlock = {
  kind: 'block';
  key: string;
  title: string;
  start: Date;
  end: Date;
  /** Data em que a ocorrência começa (a da recorrência). */
  date: LocalDate;
} & (
  | {
      source: 'event';
      eventId: number;
      color: string | null;
      /** Sinos: o evento tem despertador ligado no início / no fim. */
      startAlarm: boolean;
      endAlarm: boolean;
    }
  | { source: 'alarm'; alarmId: number; ringIndex: number; enabled: boolean; skipped: boolean }
);

export type AgendaMarker = {
  kind: 'marker';
  key: string;
  source: 'alarm';
  alarmId: number;
  ringIndex: number;
  title: string;
  at: Date;
  date: LocalDate;
  enabled: boolean;
  skipped: boolean;
};

export type AgendaItem = AgendaBlock | AgendaMarker;

const MINUTE_MS = 60_000;

export const UNTITLED_ALARM = 'Despertador';

export function itemStart(item: AgendaItem): Date {
  return item.kind === 'block' ? item.start : item.at;
}

/**
 * Itens que tocam o intervalo `[from, to]` (datas inclusivas, no fuso do aparelho).
 * Blocos que começam antes e terminam dentro dele (ou atravessam a meia-noite)
 * também entram: a tela recorta.
 */
export function projectAgenda(
  from: LocalDate,
  to: LocalDate,
  alarms: readonly AlarmWithRings[],
  events: readonly CalendarEvent[],
): AgendaItem[] {
  const windowStart = atTime(from, 0, 0);
  const windowEnd = atTime(addDays(to, 1), 0, 0);
  const overlaps = (start: Date, end: Date) => start < windowEnd && end > windowStart;
  const inside = (at: Date) => at >= windowStart && at < windowEnd;

  // Um dia antes do início: o evento das 23h de ontem que acaba à 1h de hoje.
  const dates: LocalDate[] = [];
  for (let d = addDays(from, -1); epochDay(d) <= epochDay(to); d = addDays(d, 1)) dates.push(d);

  const items: AgendaItem[] = [];
  const alarmByEvent = new Map<number, AlarmWithRings>();
  for (const alarm of alarms) if (alarm.eventId !== null) alarmByEvent.set(alarm.eventId, alarm);

  for (const event of events) {
    const recurrence = recurrenceOf(event);
    const alarm = alarmByEvent.get(event.id);
    const ringOn = (role: AlarmRing['role']) =>
      !!alarm?.enabled && alarm.rings.some((r) => r.role === role);

    for (const date of dates) {
      if (!matches(recurrence, date)) continue;
      const start = atTime(date, event.startHour, event.startMinute);
      const end = new Date(start.getTime() + event.durationMin * MINUTE_MS);
      if (!overlaps(start, end)) continue;
      items.push({
        kind: 'block',
        source: 'event',
        key: `event-${event.id}-${date}`,
        eventId: event.id,
        title: event.title,
        color: event.color,
        start,
        end,
        date,
        startAlarm: ringOn('event_start'),
        endAlarm: ringOn('event_end'),
      });
    }
  }

  for (const alarm of alarms) {
    if (alarm.eventId !== null) continue; // aparece como os sinos do evento
    const recurrence = recurrenceOf(alarm);
    const title = alarm.label.trim() || UNTITLED_ALARM;
    const rings = [...alarm.rings].sort((a, b) => a.position - b.position);

    for (const date of dates) {
      if (!matches(recurrence, date)) continue;
      rings.forEach((ring, ringIndex) => {
        const at = atTime(addDays(date, ring.dayOffset), ring.hour, ring.minute);
        const skipped = alarm.skipNextFireAt === at.getTime();
        const key = `alarm-${alarm.id}-${ring.position}-${date}`;
        const common = { alarmId: alarm.id, ringIndex, title, date, enabled: alarm.enabled, skipped, key };

        if (alarm.agendaDurationMin) {
          const end = new Date(at.getTime() + alarm.agendaDurationMin * MINUTE_MS);
          if (overlaps(at, end)) items.push({ kind: 'block', source: 'alarm', start: at, end, ...common });
        } else if (inside(at)) {
          items.push({ kind: 'marker', source: 'alarm', at, ...common });
        }
      });
    }
  }

  return items.sort((a, b) => itemStart(a).getTime() - itemStart(b).getTime() || a.key.localeCompare(b.key));
}
