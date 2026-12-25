/** Textos de data e hora para a tela, em português. */
import { formatTime } from './drafts';
import { addDays, dayOfWeek, toLocalDate, type LocalDate } from './localDate';

const WEEKDAYS_SHORT = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const WEEKDAYS_LONG = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function clock(at: Date): string {
  return formatTime({ hour: at.getHours(), minute: at.getMinutes() });
}

/** "hoje às 07:00", "amanhã às 07:00", "qua, 12/ago às 07:00". */
export function when(at: Date, now: Date = new Date()): string {
  const date = toLocalDate(at);
  const todayDate = toLocalDate(now);
  if (date === todayDate) return `hoje às ${clock(at)}`;
  if (date === addDays(todayDate, 1)) return `amanhã às ${clock(at)}`;
  return `${shortDate(date)} às ${clock(at)}`;
}

/** "qua, 12/ago". */
export function shortDate(date: LocalDate): string {
  const [, m, d] = date.split('-').map(Number);
  return `${WEEKDAYS_SHORT[dayOfWeek(date) - 1]}, ${d}/${MONTHS_SHORT[m - 1]}`;
}

/** "Quarta, 12 de agosto". */
export function longDate(date: LocalDate): string {
  const [, m, d] = date.split('-').map(Number);
  const weekday = WEEKDAYS_LONG[dayOfWeek(date) - 1];
  const months = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  return `${weekday[0].toUpperCase()}${weekday.slice(1)}, ${d} de ${months[m - 1]}`;
}

export function weekdayShort(date: LocalDate): string {
  return WEEKDAYS_SHORT[dayOfWeek(date) - 1];
}

/** "em 25 min", "em 3 h 10", "em 2 dias". Para o "toca em…" da lista. */
export function fromNow(at: Date, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.round((at.getTime() - now.getTime()) / 60_000));
  if (minutes < 60) return `em ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest === 0 ? `em ${hours} h` : `em ${hours} h ${String(rest).padStart(2, '0')}`;
  }
  const days = Math.round(hours / 24);
  return `em ${days} ${days === 1 ? 'dia' : 'dias'}`;
}
