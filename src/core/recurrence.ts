/**
 * Como um despertador ou evento se repete. Porte fiel do `Recurrence.kt` do Alvorada,
 * que continua sendo a fonte da verdade no módulo nativo: os dois lados rodam os
 * mesmos casos de `shared/recurrence-fixtures.json`.
 *
 * Tudo aqui é puro: dada uma data, a recorrência responde sim ou não.
 */
import type { RepeatKind } from '../db/schema';
import {
  type DayOfWeek,
  type LocalDate,
  dayOfMonth,
  dayOfWeek,
  epochDay,
  floorMod,
  lengthOfMonth,
  monthOf,
  addDays,
  mondayOf,
} from './localDate';

export type { RepeatKind };

/** Dias da semana: bit 0 = segunda … bit 6 = domingo. */
export const DayMask = {
  NONE: 0,
  EVERY_DAY: 0b1111111,
  WEEKDAYS: 0b0011111,
  WEEKEND: 0b1100000,

  bitOf: (day: DayOfWeek) => 1 << (day - 1),
  contains: (mask: number, day: DayOfWeek) => (mask & DayMask.bitOf(day)) !== 0,
  toggle: (mask: number, day: DayOfWeek) => mask ^ DayMask.bitOf(day),
  daysIn: (mask: number) =>
    ([1, 2, 3, 4, 5, 6, 7] as DayOfWeek[]).filter((d) => DayMask.contains(mask, d)),

  SHORT_LABELS: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const,
  shortLabel: (day: DayOfWeek) => DayMask.SHORT_LABELS[day - 1],

  /** "Todo dia", "Seg–Sex", "Seg, Qua e Sex". */
  describe(mask: number): string {
    switch (mask) {
      case DayMask.NONE:
        return 'Nenhum dia';
      case DayMask.EVERY_DAY:
        return 'Todo dia';
      case DayMask.WEEKDAYS:
        return 'Seg–Sex';
      case DayMask.WEEKEND:
        return 'Fim de semana';
      default:
        return DayMask.daysIn(mask).map(DayMask.shortLabel).join(', ');
    }
  },
};

/**
 * Ocorrências de um dia da semana dentro do mês. Bits 0..4 = 1ª a 5ª; bit 5 = a
 * última, que não é o mesmo que a 5ª: meses com quatro sextas não têm 5ª sexta.
 */
export const OrdinalMask = {
  NONE: 0,
  LAST: 1 << 5,
  LABELS: ['1ª', '2ª', '3ª', '4ª', '5ª'] as const,

  bitOf: (index: number) => 1 << index,
  contains: (mask: number, index: number) => (mask & OrdinalMask.bitOf(index)) !== 0,
  toggle: (mask: number, index: number) => mask ^ OrdinalMask.bitOf(index),
  hasLast: (mask: number) => (mask & OrdinalMask.LAST) !== 0,
  toggleLast: (mask: number) => mask ^ OrdinalMask.LAST,
  /** 0 = primeira ocorrência do dia da semana no mês. */
  ordinalOf: (date: LocalDate) => Math.floor((dayOfMonth(date) - 1) / 7),
  isLastOfMonth: (date: LocalDate) => monthOf(addDays(date, 7)) !== monthOf(date),
  matches: (mask: number, date: LocalDate) =>
    OrdinalMask.contains(mask, OrdinalMask.ordinalOf(date)) ||
    (OrdinalMask.hasLast(mask) && OrdinalMask.isLastOfMonth(date)),

  /** "1ª e última", "2ª e 4ª". */
  describe(mask: number): string {
    const parts: string[] = OrdinalMask.LABELS.filter((_, i) => OrdinalMask.contains(mask, i));
    if (OrdinalMask.hasLast(mask)) parts.push('última');
    return joinPtBr(parts);
  },
};

/**
 * Dias do calendário. Bits 0..30 = dias 1..31; bit 31 = último dia do mês.
 *
 * O bit 31 faz o valor ficar negativo em 32 bits (`1 << 31` é -2147483648) — no JS,
 * no `Int` do Kotlin e no SQLite. Os três concordam, e `&` continua funcionando.
 */
export const MonthDayMask = {
  NONE: 0,
  LAST_DAY: 1 << 31,

  bitOf: (day: number) => 1 << (day - 1),
  contains: (mask: number, day: number) => (mask & MonthDayMask.bitOf(day)) !== 0,
  toggle: (mask: number, day: number) => mask ^ MonthDayMask.bitOf(day),
  hasLastDay: (mask: number) => (mask & MonthDayMask.LAST_DAY) !== 0,
  toggleLastDay: (mask: number) => mask ^ MonthDayMask.LAST_DAY,
  matches: (mask: number, date: LocalDate) =>
    MonthDayMask.contains(mask, dayOfMonth(date)) ||
    (MonthDayMask.hasLastDay(mask) && dayOfMonth(date) === lengthOfMonth(date)),
  daysIn: (mask: number) =>
    Array.from({ length: 31 }, (_, i) => i + 1).filter((d) => MonthDayMask.contains(mask, d)),

  /** "Dia 15" · "Dias 15, 30 e último". */
  describe(mask: number): string {
    const days = MonthDayMask.daysIn(mask).map(String);
    if (MonthDayMask.hasLastDay(mask)) days.push('último');
    if (days.length === 0) return 'Nenhum dia';
    return `${days.length === 1 ? 'Dia' : 'Dias'} ${joinPtBr(days)}`;
  },
};

export type Recurrence = {
  repeatKind: RepeatKind;
  /** Dias da semana. Usado por tudo, menos `MONTHLY_DAYS`. */
  daysMask: number;
  /** Só `WEEK_INTERVAL`: 2 = quinzenal. */
  intervalWeeks: number;
  /** Fase de `WEEK_INTERVAL`, ou a data única de `ONCE`. */
  anchorDate: LocalDate | null;
  ordinalMask: number;
  monthDaysMask: number;
};

/** Segunda-feira. Só serve para a fase ficar estável quando não há âncora. */
export const DEFAULT_ANCHOR: LocalDate = '2024-01-01';

export function weekly(daysMask: number): Recurrence {
  return { ...EMPTY_RECURRENCE, repeatKind: 'WEEKLY', daysMask };
}

export function once(date: LocalDate): Recurrence {
  return { ...EMPTY_RECURRENCE, repeatKind: 'ONCE', anchorDate: date };
}

export const EMPTY_RECURRENCE: Recurrence = {
  repeatKind: 'WEEKLY',
  daysMask: DayMask.NONE,
  intervalWeeks: 2,
  anchorDate: null,
  ordinalMask: OrdinalMask.NONE,
  monthDaysMask: MonthDayMask.NONE,
};

/** Só os campos de recorrência de uma linha de `alarms` ou `events`. */
export function recurrenceOf(row: Recurrence): Recurrence {
  return {
    repeatKind: row.repeatKind,
    daysMask: row.daysMask,
    intervalWeeks: row.intervalWeeks,
    anchorDate: row.anchorDate,
    ordinalMask: row.ordinalMask,
    monthDaysMask: row.monthDaysMask,
  };
}

/**
 * `false` quando a configuração nunca produz um disparo. A UI usa isto para impedir
 * que um despertador seja salvo mudo. Data no passado ainda é válida: quem diz que
 * ela não tem futuro é o cálculo do próximo disparo.
 */
export function canFire(r: Recurrence): boolean {
  switch (r.repeatKind) {
    case 'WEEKLY':
      return r.daysMask !== DayMask.NONE;
    case 'WEEK_INTERVAL':
      return r.daysMask !== DayMask.NONE && r.intervalWeeks >= 1;
    case 'MONTHLY_ORDINAL':
      return r.daysMask !== DayMask.NONE && r.ordinalMask !== OrdinalMask.NONE;
    case 'MONTHLY_DAYS':
      return r.monthDaysMask !== MonthDayMask.NONE;
    case 'ONCE':
      return r.anchorDate !== null;
  }
}

export function matches(r: Recurrence, date: LocalDate): boolean {
  switch (r.repeatKind) {
    case 'WEEKLY':
      return DayMask.contains(r.daysMask, dayOfWeek(date));
    case 'ONCE':
      return date === r.anchorDate;
    case 'WEEK_INTERVAL':
      return DayMask.contains(r.daysMask, dayOfWeek(date)) && weekPhase(r, date) === 0;
    case 'MONTHLY_ORDINAL':
      return DayMask.contains(r.daysMask, dayOfWeek(date)) && OrdinalMask.matches(r.ordinalMask, date);
    case 'MONTHLY_DAYS':
      return MonthDayMask.matches(r.monthDaysMask, date);
  }
}

/**
 * Semanas de distância da âncora, módulo o intervalo. Zero = semana válida. Compara
 * as segundas-feiras, para a fase não depender do dia em que a âncora foi criada; e
 * usa `floorMod`, para datas antes da âncora não inverterem a fase.
 */
function weekPhase(r: Recurrence, date: LocalDate): number {
  const anchorMonday = mondayOf(r.anchorDate ?? DEFAULT_ANCHOR);
  const weeks = (epochDay(mondayOf(date)) - epochDay(anchorMonday)) / 7;
  return floorMod(weeks, Math.max(1, r.intervalWeeks));
}

/** Rótulo curto para listas. */
export function describe(r: Recurrence): string {
  switch (r.repeatKind) {
    case 'WEEKLY':
      return DayMask.describe(r.daysMask);
    case 'WEEK_INTERVAL':
      return r.intervalWeeks <= 1
        ? DayMask.describe(r.daysMask)
        : `${DayMask.describe(r.daysMask)} · a cada ${r.intervalWeeks} semanas`;
    case 'MONTHLY_ORDINAL':
      return `${DayMask.describe(r.daysMask)} · ${OrdinalMask.describe(r.ordinalMask)} do mês`;
    case 'MONTHLY_DAYS':
      return MonthDayMask.describe(r.monthDaysMask);
    case 'ONCE': {
      if (!r.anchorDate) return 'Sem data';
      const [, m, d] = r.anchorDate.split('-');
      return `Uma vez em ${d}/${m}`;
    }
  }
}

/** "a", "a e b", "a, b e c". */
function joinPtBr(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}
