/**
 * @jest-environment ./jest/timezone-environment.js
 * @jest-environment-options {"timezone": "America/Sao_Paulo"}
 */
import { dayOfWeek, lengthOfMonth, localDate, mondayOf } from '../localDate';
import {
  DayMask,
  MonthDayMask,
  OrdinalMask,
  canFire,
  describe as describeRecurrence,
  once,
  weekly,
} from '../recurrence';
import { COVERED_ZONES, fixtures, rec, runFixtures } from '../testing/fixtures';

describe('casos compartilhados (São Paulo)', () => {
  runFixtures('America/Sao_Paulo');

  it('todo fuso dos casos tem um arquivo de teste rodando ele', () => {
    const zones = new Set(fixtures.nextFire.map((c) => c.zone));
    for (const zone of zones) expect(COVERED_ZONES).toContain(zone);
  });
});

describe('localDate', () => {
  it('dia da semana segue o java.time (1 = segunda)', () => {
    expect(dayOfWeek('2026-08-03')).toBe(1);
    expect(dayOfWeek('2026-08-09')).toBe(7);
    expect(dayOfWeek('1970-01-01')).toBe(4);
  });

  it('segunda-feira da semana e tamanho do mês', () => {
    expect(mondayOf('2026-08-09')).toBe('2026-08-03');
    expect(lengthOfMonth('2028-02-10')).toBe(29);
    expect(localDate(2026, 2, 3)).toBe('2026-02-03');
  });
});

describe('contratos', () => {
  it('não dispara sem as peças que o modo exige', () => {
    expect(canFire(weekly(DayMask.NONE))).toBe(false);
    expect(canFire(rec({ repeatKind: 'MONTHLY_ORDINAL', daysMask: 16 }))).toBe(false);
    expect(canFire(rec({ repeatKind: 'MONTHLY_ORDINAL', ordinalMask: OrdinalMask.LAST }))).toBe(false);
    expect(canFire(rec({ repeatKind: 'MONTHLY_DAYS' }))).toBe(false);
    expect(canFire(rec({ repeatKind: 'MONTHLY_DAYS', monthDaysMask: MonthDayMask.LAST_DAY }))).toBe(true);
    expect(canFire(rec({ repeatKind: 'ONCE' }))).toBe(false);
  });

  it('o bit do último dia do mês é o mesmo número que o Kotlin e o SQLite guardam', () => {
    expect(MonthDayMask.LAST_DAY).toBe(-2147483648);
  });
});

describe('rótulos', () => {
  const friday = DayMask.bitOf(5);

  it.each([
    [weekly(DayMask.EVERY_DAY), 'Todo dia'],
    [weekly(DayMask.WEEKDAYS), 'Seg–Sex'],
    [weekly(DayMask.bitOf(1) | DayMask.bitOf(3) | friday), 'Seg, Qua, Sex'],
    [rec({ repeatKind: 'WEEK_INTERVAL', daysMask: friday, intervalWeeks: 2 }), 'Sex · a cada 2 semanas'],
    [rec({ repeatKind: 'MONTHLY_ORDINAL', daysMask: friday, ordinalMask: OrdinalMask.LAST }), 'Sex · última do mês'],
    [
      rec({ repeatKind: 'MONTHLY_ORDINAL', daysMask: friday, ordinalMask: OrdinalMask.bitOf(0) | OrdinalMask.LAST }),
      'Sex · 1ª e última do mês',
    ],
    [
      rec({
        repeatKind: 'MONTHLY_DAYS',
        monthDaysMask: MonthDayMask.bitOf(15) | MonthDayMask.bitOf(30) | MonthDayMask.LAST_DAY,
      }),
      'Dias 15, 30 e último',
    ],
    [rec({ repeatKind: 'MONTHLY_DAYS', monthDaysMask: MonthDayMask.bitOf(15) }), 'Dia 15'],
    [once('2026-08-18'), 'Uma vez em 18/08'],
  ])('%#: %s', (recurrence, label) => {
    expect(describeRecurrence(recurrence)).toBe(label);
  });
});
