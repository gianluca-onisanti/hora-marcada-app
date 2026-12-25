/**
 * @jest-environment ./jest/timezone-environment.js
 * @jest-environment-options {"timezone": "America/Sao_Paulo"}
 */
import type { AgendaItem } from '../agendaProjection';
import { atTime } from '../localDate';
import { layoutDay } from '../timelineLayout';

const day = '2026-08-05';

function block(key: string, from: [number, number], to: [number, number], date = day, endDate = date): AgendaItem {
  return {
    kind: 'block',
    source: 'event',
    key,
    eventId: 1,
    title: key,
    color: null,
    start: atTime(date, ...from),
    end: atTime(endDate, ...to),
    date,
    startAlarm: false,
    endAlarm: false,
  };
}

function marker(key: string, at: [number, number]): AgendaItem {
  return {
    kind: 'marker',
    source: 'alarm',
    key,
    alarmId: 1,
    ringIndex: 0,
    title: key,
    at: atTime(day, ...at),
    date: day,
    enabled: true,
    skipped: false,
  };
}

const summary = (items: ReturnType<typeof layoutDay>) =>
  Object.fromEntries(items.map((p) => [p.item.key, `${p.top}-${p.bottom} col ${p.column + 1}/${p.columns}`]));

describe('layout do dia', () => {
  it('itens separados no tempo ocupam a largura toda', () => {
    expect(summary(layoutDay(day, [block('a', [9, 0], [10, 0]), block('b', [11, 0], [12, 0])], 20))).toEqual({
      a: '540-600 col 1/1',
      b: '660-720 col 1/1',
    });
  });

  it('itens simultâneos dividem a largura', () => {
    const items = [block('a', [9, 0], [11, 0]), block('b', [10, 0], [12, 0]), block('c', [10, 30], [11, 30])];
    expect(summary(layoutDay(day, items, 20))).toEqual({
      a: '540-660 col 1/3',
      b: '600-720 col 2/3',
      c: '630-690 col 3/3',
    });
  });

  it('uma coluna liberada é reaproveitada dentro do mesmo grupo', () => {
    const items = [block('longo', [9, 0], [12, 0]), block('cedo', [9, 0], [10, 0]), block('depois', [10, 0], [11, 0])];
    expect(summary(layoutDay(day, items, 20))).toEqual({
      longo: '540-720 col 1/2',
      cedo: '540-600 col 2/2',
      depois: '600-660 col 2/2',
    });
  });

  it('um marcador tem altura mínima e não fica embaixo de um bloco', () => {
    expect(summary(layoutDay(day, [block('a', [7, 0], [8, 0]), marker('som', [7, 30])], 30))).toEqual({
      a: '420-480 col 1/2',
      som: '450-480 col 2/2',
    });
  });

  it('o bloco que vem de ontem é recortado na meia-noite', () => {
    const [placed] = layoutDay(day, [block('plantão', [23, 0], [1, 0], '2026-08-04', day)], 20);
    expect([placed.top, placed.bottom, placed.continuesBefore, placed.continuesAfter]).toEqual([0, 60, true, false]);
  });

  it('itens de outros dias ficam de fora', () => {
    expect(layoutDay(day, [block('amanhã', [9, 0], [10, 0], '2026-08-06')], 20)).toEqual([]);
  });
});
