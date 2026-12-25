import {
  alarmRings,
  eventEnd,
  eventRings,
  formatDuration,
  newAlarmDraft,
  newEventDraft,
  validateAlarm,
  validateEvent,
} from '../drafts';
import { DayMask, weekly } from '../recurrence';

describe('despertador', () => {
  it('um despertador novo já pode ser salvo, sem duração na agenda', () => {
    const draft = newAlarmDraft();
    expect(validateAlarm(draft)).toEqual([]);
    expect(draft.agendaDurationMin).toBeNull();
  });

  it('aceita até três horários distintos e os grava em ordem de horário', () => {
    const draft = {
      ...newAlarmDraft(),
      times: [
        { hour: 21, minute: 0 },
        { hour: 6, minute: 0 },
        { hour: 13, minute: 30 },
      ],
    };
    expect(validateAlarm(draft)).toEqual([]);
    expect(alarmRings(draft).map((r) => [r.position, r.hour, r.minute])).toEqual([
      [0, 6, 0],
      [1, 13, 30],
      [2, 21, 0],
    ]);
  });

  it('recusa quatro horários, horários repetidos e nenhum horário', () => {
    const t = (hour: number) => ({ hour, minute: 0 });
    expect(validateAlarm({ ...newAlarmDraft(), times: [t(1), t(2), t(3), t(4)] })).toHaveLength(1);
    expect(validateAlarm({ ...newAlarmDraft(), times: [t(7), t(7)] })).toHaveLength(1);
    expect(validateAlarm({ ...newAlarmDraft(), times: [] })).toHaveLength(1);
  });

  it('recusa uma recorrência que nunca toca', () => {
    expect(validateAlarm({ ...newAlarmDraft(), recurrence: weekly(DayMask.NONE) })).toEqual([
      'Escolha pelo menos um dia da semana.',
    ]);
  });
});

describe('evento', () => {
  it('fim no mesmo dia e fim que cruza a meia-noite', () => {
    expect(eventEnd({ hour: 9, minute: 0 }, 90)).toEqual({ hour: 10, minute: 30, dayOffset: 0 });
    expect(eventEnd({ hour: 23, minute: 0 }, 120)).toEqual({ hour: 1, minute: 0, dayOffset: 1 });
    expect(eventEnd({ hour: 8, minute: 0 }, 24 * 60)).toEqual({ hour: 8, minute: 0, dayOffset: 1 });
  });

  it('os toques do despertador saem do início e do fim do evento', () => {
    const draft = { ...newEventDraft('2026-08-05'), title: 'Academia', start: { hour: 23, minute: 0 }, durationMin: 120 };
    expect(eventRings(draft)).toEqual([]);
    expect(eventRings({ ...draft, startAlarm: true, endAlarm: true })).toEqual([
      { position: 0, hour: 23, minute: 0, role: 'event_start', dayOffset: 0 },
      { position: 1, hour: 1, minute: 0, role: 'event_end', dayOffset: 1 },
    ]);
    expect(eventRings({ ...draft, endAlarm: true })).toEqual([
      { position: 0, hour: 1, minute: 0, role: 'event_end', dayOffset: 1 },
    ]);
  });

  it('precisa de título e de duração entre 1 min e 24 h', () => {
    const draft = newEventDraft('2026-08-05');
    expect(validateEvent(draft)).toEqual(['Dê um título ao evento.']);
    expect(validateEvent({ ...draft, title: 'x', durationMin: 0 })).toHaveLength(1);
    expect(validateEvent({ ...draft, title: 'x', durationMin: 24 * 60 + 1 })).toHaveLength(1);
    expect(validateEvent({ ...draft, title: 'x' })).toEqual([]);
  });
});

it('durações legíveis', () => {
  expect(formatDuration(30)).toBe('30 min');
  expect(formatDuration(60)).toBe('1 h');
  expect(formatDuration(90)).toBe('1 h 30');
});
