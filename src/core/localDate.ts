/**
 * Uma data de calendário, sem hora nem fuso: `yyyy-MM-dd`.
 *
 * String de propósito: é o formato da coluna `anchor_date`, compara em ordem
 * cronológica com `<`, e não carrega fuso nenhum que um `Date` arrastaria junto.
 * Toda aritmética passa por "dias desde 1970-01-01" em UTC, onde todo dia tem 24h:
 * contar dias pelo relógio local erraria por um nas viradas de horário de verão.
 */
export type LocalDate = string;

const DAY_MS = 86_400_000;

/** Dia da semana como no java.time: 1 = segunda … 7 = domingo. */
export type DayOfWeek = 1 | 2 | 3 | 4 | 5 | 6 | 7;

function parts(date: LocalDate): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Data inválida: "${date}" (esperado yyyy-MM-dd)`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export function localDate(year: number, month: number, day: number): LocalDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function epochDay(date: LocalDate): number {
  const [y, m, d] = parts(date);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromEpochDay(day: number): LocalDate {
  const utc = new Date(day * DAY_MS);
  return localDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromEpochDay(epochDay(date) + days);
}

/** Quantos dias de [from] até [to]: negativo se [to] vem antes. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return epochDay(to) - epochDay(from);
}

export function floorMod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

export function dayOfWeek(date: LocalDate): DayOfWeek {
  // 1970-01-01 foi uma quinta (4).
  return (floorMod(epochDay(date) + 3, 7) + 1) as DayOfWeek;
}

export function dayOfMonth(date: LocalDate): number {
  return parts(date)[2];
}

export function monthOf(date: LocalDate): number {
  return parts(date)[1];
}

export function yearOf(date: LocalDate): number {
  return parts(date)[0];
}

export function lengthOfMonth(date: LocalDate): number {
  const [y, m] = parts(date);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** A segunda-feira da semana desta data. */
export function mondayOf(date: LocalDate): LocalDate {
  return addDays(date, 1 - dayOfWeek(date));
}

/** A data local (do fuso do aparelho) de um instante. */
export function toLocalDate(instant: Date): LocalDate {
  return localDate(instant.getFullYear(), instant.getMonth() + 1, instant.getDate());
}

export function today(now: Date = new Date()): LocalDate {
  return toLocalDate(now);
}

/**
 * O instante em que o relógio local marca [hour]:[minute] nesta data.
 *
 * Num dia de adiantamento do horário de verão o horário pode não existir. O `Date`
 * resolve empurrando para a frente (02:30 vira 03:30), como o `atZone` do java.time
 * no V1: para um despertador, tocar depois é melhor do que não tocar.
 */
export function atTime(date: LocalDate, hour: number, minute: number): Date {
  const [y, m, d] = parts(date);
  return new Date(y, m - 1, d, hour, minute, 0, 0);
}
