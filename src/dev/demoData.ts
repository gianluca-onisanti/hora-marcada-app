/**
 * Dados de exemplo para a versão web (só para olhar as telas; ver app.config.js).
 * Entram uma vez por navegador, e só se o banco estiver vazio: apagar tudo depois não
 * os traz de volta.
 */
import { DEFAULT_RING_SETTINGS, newAlarmDraft, newEventDraft } from '../core/drafts';
import { addDays, today } from '../core/localDate';
import { DayMask, once, weekly } from '../core/recurrence';
import { db } from '../db/client';
import { createFolder, saveAlarm, saveEvent } from '../db/repository';
import { alarms, events } from '../db/schema';
import { EVENT_COLORS } from '../theme';

const SEEDED_KEY = 'horaMarcada.demoSeeded';

export function seedDemoDataOnce() {
  if (typeof localStorage === 'undefined' || localStorage.getItem(SEEDED_KEY)) return;
  localStorage.setItem(SEEDED_KEY, '1');

  const empty = db.select({ id: alarms.id }).from(alarms).limit(1).all().length === 0
    && db.select({ id: events.id }).from(events).limit(1).all().length === 0;
  if (!empty) return;

  const day = today();
  const home = createFolder('Casa');
  const work = createFolder('Trabalho');

  saveAlarm({
    ...newAlarmDraft(),
    label: 'Acordar',
    folderId: home,
    recurrence: weekly(DayMask.WEEKDAYS),
    times: [{ hour: 6, minute: 30 }, { hour: 6, minute: 40 }, { hour: 6, minute: 50 }],
    snoozeMinutes: 5,
    maxSnoozes: 2,
  });
  saveAlarm({
    ...newAlarmDraft(),
    label: 'Remédio',
    folderId: home,
    recurrence: weekly(DayMask.EVERY_DAY),
    times: [{ hour: 8, minute: 0 }, { hour: 20, minute: 0 }],
    maxSnoozes: 0,
  });
  saveAlarm({
    ...newAlarmDraft(),
    label: 'Fim de semana',
    folderId: home,
    recurrence: weekly(DayMask.WEEKEND),
    times: [{ hour: 9, minute: 30 }],
    enabled: false,
  });
  saveAlarm({
    ...newAlarmDraft(),
    label: 'Daily',
    folderId: work,
    recurrence: weekly(DayMask.WEEKDAYS),
    times: [{ hour: 9, minute: 55 }],
    agendaDurationMin: 15,
  });
  saveAlarm({
    ...newAlarmDraft(),
    label: 'Buscar encomenda',
    recurrence: once(addDays(day, 1)),
    times: [{ hour: 14, minute: 0 }],
  });

  saveEvent({
    ...newEventDraft(day),
    title: 'Academia',
    folderId: home,
    color: EVENT_COLORS[0],
    recurrence: weekly(DayMask.bitOf(1) | DayMask.bitOf(3) | DayMask.bitOf(5) | DayMask.bitOf(4)),
    start: { hour: 7, minute: 15 },
    durationMin: 60,
    startAlarm: true,
  });
  saveEvent({
    ...newEventDraft(day),
    title: 'Reunião com o time',
    notes: 'Revisar o planejamento da semana.',
    folderId: work,
    color: EVENT_COLORS[1],
    recurrence: weekly(DayMask.WEEKDAYS),
    start: { hour: 10, minute: 30 },
    durationMin: 90,
    startAlarm: true,
    endAlarm: true,
    ringSettings: { ...DEFAULT_RING_SETTINGS, snoozeMinutes: 3 },
  });
  saveEvent({
    ...newEventDraft(day),
    title: 'Almoço',
    color: EVENT_COLORS[2],
    start: { hour: 12, minute: 30 },
    durationMin: 60,
  });
  saveEvent({
    ...newEventDraft(day),
    title: 'Aula de inglês',
    color: EVENT_COLORS[4],
    recurrence: weekly(DayMask.bitOf(2) | DayMask.bitOf(4)),
    start: { hour: 19, minute: 0 },
    durationMin: 90,
    endAlarm: true,
  });
  saveEvent({
    ...newEventDraft(addDays(day, 2)),
    title: 'Dentista',
    color: EVENT_COLORS[3],
    start: { hour: 15, minute: 0 },
    durationMin: 45,
    startAlarm: true,
  });
}
