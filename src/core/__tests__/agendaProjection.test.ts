/**
 * @jest-environment ./jest/timezone-environment.js
 * @jest-environment-options {"timezone": "America/Sao_Paulo"}
 */
import type { AlarmRing, CalendarEvent } from '../../db/schema';
import { projectAgenda, type AgendaItem, type AlarmWithRings } from '../agendaProjection';
import { atTime } from '../localDate';
import { DayMask } from '../recurrence';
import { format } from '../testing/fixtures';

let nextId = 1;

function ring(alarmId: number, position: number, hour: number, minute = 0, extra: Partial<AlarmRing> = {}): AlarmRing {
  return { id: nextId++, alarmId, position, hour, minute, role: 'time', dayOffset: 0, ...extra };
}

function alarm(overrides: Partial<AlarmWithRings> & { id: number; rings: AlarmRing[] }): AlarmWithRings {
  return {
    folderId: null,
    label: '',
    eventId: null,
    repeatKind: 'WEEKLY',
    daysMask: DayMask.EVERY_DAY,
    intervalWeeks: 2,
    anchorDate: null,
    ordinalMask: 0,
    monthDaysMask: 0,
    soundUri: null,
    soundIsSystem: true,
    soundLabel: null,
    volumePercent: 100,
    escalateVolume: true,
    vibrate: true,
    snoozeMinutes: 5,
    maxSnoozes: 3,
    enabled: true,
    skipNextFireAt: null,
    agendaDurationMin: null,
    createdAt: 0,
    ...overrides,
  };
}

function event(overrides: Partial<CalendarEvent> & { id: number }): CalendarEvent {
  return {
    title: 'Evento',
    notes: null,
    folderId: null,
    color: null,
    startHour: 9,
    startMinute: 0,
    durationMin: 60,
    repeatKind: 'WEEKLY',
    daysMask: DayMask.EVERY_DAY,
    intervalWeeks: 2,
    anchorDate: null,
    ordinalMask: 0,
    monthDaysMask: 0,
    createdAt: 0,
    ...overrides,
  };
}

/** Resumo legível de um item, para comparar sem depender da forma do objeto. */
function summary(item: AgendaItem): string {
  if (item.kind === 'marker') return `marcador ${format(item.at)} ${item.title}`;
  const bells = item.source === 'event' ? `${item.startAlarm ? ' 🔔início' : ''}${item.endAlarm ? ' 🔔fim' : ''}` : '';
  return `bloco ${format(item.start)}→${format(item.end)} ${item.title}${bells}`;
}

const day = '2026-08-05'; // quarta

describe('projeção da agenda', () => {
  it('despertador sem duração vira um marcador por toque', () => {
    const a = alarm({ id: 1, label: 'Acordar', rings: [ring(1, 0, 6), ring(1, 1, 13, 30), ring(1, 2, 21)] });
    expect(projectAgenda(day, day, [a], []).map(summary)).toEqual([
      'marcador 2026-08-05T06:00 Acordar',
      'marcador 2026-08-05T13:30 Acordar',
      'marcador 2026-08-05T21:00 Acordar',
    ]);
  });

  it('despertador com duração vira um bloco por toque', () => {
    const a = alarm({ id: 1, label: 'Remédio', agendaDurationMin: 30, rings: [ring(1, 0, 8), ring(1, 1, 20)] });
    expect(projectAgenda(day, day, [a], []).map(summary)).toEqual([
      'bloco 2026-08-05T08:00→2026-08-05T08:30 Remédio',
      'bloco 2026-08-05T20:00→2026-08-05T20:30 Remédio',
    ]);
  });

  it('despertador sem título aparece como "Despertador"', () => {
    const a = alarm({ id: 1, rings: [ring(1, 0, 7)] });
    expect(projectAgenda(day, day, [a], []).map(summary)).toEqual(['marcador 2026-08-05T07:00 Despertador']);
  });

  it('evento sem despertador é só um bloco', () => {
    const e = event({ id: 1, title: 'Reunião', startHour: 14, durationMin: 90 });
    expect(projectAgenda(day, day, [], [e]).map(summary)).toEqual([
      'bloco 2026-08-05T14:00→2026-08-05T15:30 Reunião',
    ]);
  });

  it('o despertador de um evento vira os sinos do bloco, sem item próprio', () => {
    const e = event({ id: 7, title: 'Academia', startHour: 7, durationMin: 60 });
    const a = alarm({
      id: 1,
      eventId: 7,
      rings: [ring(1, 0, 7, 0, { role: 'event_start' }), ring(1, 1, 8, 0, { role: 'event_end' })],
    });
    expect(projectAgenda(day, day, [a], [e]).map(summary)).toEqual([
      'bloco 2026-08-05T07:00→2026-08-05T08:00 Academia 🔔início 🔔fim',
    ]);
  });

  it('sino só no fim, e nenhum sino com o despertador do evento desligado', () => {
    const e = event({ id: 7, title: 'Foco', startHour: 9 });
    const endOnly = alarm({ id: 1, eventId: 7, rings: [ring(1, 0, 10, 0, { role: 'event_end' })] });
    expect(projectAgenda(day, day, [endOnly], [e]).map(summary)).toEqual([
      'bloco 2026-08-05T09:00→2026-08-05T10:00 Foco 🔔fim',
    ]);
    expect(projectAgenda(day, day, [{ ...endOnly, enabled: false }], [e]).map(summary)).toEqual([
      'bloco 2026-08-05T09:00→2026-08-05T10:00 Foco',
    ]);
  });

  it('evento que cruza a meia-noite aparece nos dois dias', () => {
    const e = event({ id: 1, title: 'Plantão', startHour: 23, durationMin: 120 });
    expect(projectAgenda('2026-08-06', '2026-08-06', [], [e]).map(summary)).toEqual([
      'bloco 2026-08-05T23:00→2026-08-06T01:00 Plantão',
      'bloco 2026-08-06T23:00→2026-08-07T01:00 Plantão',
    ]);
  });

  it('respeita a recorrência de cada item', () => {
    const wednesdays = alarm({ id: 1, label: 'Quarta', daysMask: DayMask.bitOf(3), rings: [ring(1, 0, 7)] });
    const thursdays = event({ id: 1, title: 'Quinta', daysMask: DayMask.bitOf(4) });
    expect(projectAgenda('2026-08-05', '2026-08-06', [wednesdays], [thursdays]).map(summary)).toEqual([
      'marcador 2026-08-05T07:00 Quarta',
      'bloco 2026-08-06T09:00→2026-08-06T10:00 Quinta',
    ]);
  });

  it('uma semana inteira sai em ordem cronológica', () => {
    const a = alarm({ id: 1, label: 'A', rings: [ring(1, 0, 7)] });
    const items = projectAgenda('2026-08-03', '2026-08-09', [a], [event({ id: 1, title: 'E', startHour: 6 })]);
    expect(items).toHaveLength(14);
    const starts = items.map((i) => (i.kind === 'block' ? i.start : i.at).getTime());
    expect(starts).toEqual([...starts].sort((x, y) => x - y));
  });

  it('marca o toque pulado e o despertador desligado', () => {
    const at = atTime(day, 7, 0).getTime();
    const skipped = alarm({ id: 1, skipNextFireAt: at, rings: [ring(1, 0, 7), ring(1, 1, 12)] });
    const [first, second] = projectAgenda(day, day, [skipped], []);
    expect(first.kind === 'marker' && first.skipped).toBe(true);
    expect(second.kind === 'marker' && second.skipped).toBe(false);

    const [off] = projectAgenda(day, day, [alarm({ id: 2, enabled: false, rings: [ring(2, 0, 7)] })], []);
    expect(off.kind === 'marker' && off.enabled).toBe(false);
  });
});
