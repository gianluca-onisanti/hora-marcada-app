/**
 * Próximo disparo de um despertador. Porte do `NextFireCalculator.kt` do Alvorada, com
 * uma diferença: um despertador do Hora Marcada tem até três toques no dia (ou os toques
 * de início e fim de um evento), e o próximo disparo dele é o mais cedo dos toques.
 *
 * Puro de propósito: é onde moram os erros que só aparecem meses depois (virada de
 * mês, semana que dá a volta, horário de verão), e é a peça que dá para testar sem
 * aparelho.
 */
import { addDays, atTime, toLocalDate } from './localDate';
import { canFire, matches, type Recurrence } from './recurrence';

/** Um horário de toque. */
export type RingTime = {
  hour: number;
  minute: number;
  /**
   * Em quantos dias depois da data da ocorrência o toque acontece. Só o toque de fim
   * de um evento que cruza a meia-noite usa 1: a recorrência é do dia em que o evento
   * começa, e o fim cai no dia seguinte.
   */
  dayOffset?: number;
};

/**
 * Até onde procurar um dia válido. "Dia 31" pula fevereiro inteiro e "5ª sexta" pode
 * faltar por meses seguidos; um ano e meio cobre qualquer combinação com folga.
 */
const SCAN_DAYS = 550;

/**
 * Primeiro instante estritamente depois de [from] em que este toque acontece, ou
 * `null` se a recorrência nunca dispara.
 *
 * Estritamente: reagendar no exato instante do disparo não pode devolver o mesmo
 * horário e criar um laço infinito.
 */
export function nextRingFire(ring: RingTime, recurrence: Recurrence, from: Date): Date | null {
  if (!canFire(recurrence)) return null;
  const offset = ring.dayOffset ?? 0;

  // Data única não precisa de varredura; sem este atalho, uma data além do horizonte
  // simplesmente não seria encontrada.
  if (recurrence.repeatKind === 'ONCE') {
    if (!recurrence.anchorDate) return null;
    const single = atTime(addDays(recurrence.anchorDate, offset), ring.hour, ring.minute);
    return single > from ? single : null;
  }

  // Começa `offset` dias antes: o toque de fim de um evento de ontem pode ser hoje.
  const start = addDays(toLocalDate(from), -offset);
  for (let i = 0; i <= SCAN_DAYS; i++) {
    const occurrence = addDays(start, i);
    if (!matches(recurrence, occurrence)) continue;
    const candidate = atTime(addDays(occurrence, offset), ring.hour, ring.minute);
    if (candidate > from) return candidate;
  }
  return null;
}

export type NextFire = { at: Date; ringIndex: number };

/** O toque mais cedo entre todos os do despertador. Empate fica com o primeiro. */
export function nextAlarmFire(
  rings: readonly RingTime[],
  recurrence: Recurrence,
  from: Date,
): NextFire | null {
  let best: NextFire | null = null;
  rings.forEach((ring, ringIndex) => {
    const at = nextRingFire(ring, recurrence, from);
    if (at && (!best || at < best.at)) best = { at, ringIndex };
  });
  return best;
}

/**
 * O que vai acontecer no próximo toque, já considerando um pulo.
 *
 * Os dois campos existem porque a tela precisa dizer duas coisas ao mesmo tempo: qual
 * toque foi dispensado e quando o despertador volta.
 */
export type FireOutlook = {
  /** Quando ele realmente toca. `null` = nunca mais. */
  next: NextFire | null;
  /** O toque pulado, ou `null` se nenhum pulo está em vigor. */
  skipped: NextFire | null;
};

/**
 * Próximo disparo com "desligar só a próxima ativação".
 *
 * [skipFireAt] (epoch ms) só vale se bater **exatamente** com o toque que aconteceria
 * agora. É isso que faz o pulo caducar sozinho em todos os caminhos que importam: o
 * horário passou, o despertador foi reconfigurado, a recorrência mudou. Com vários
 * toques no dia, pular a próxima pula só o próximo toque, não o dia inteiro.
 */
export function outlook(
  rings: readonly RingTime[],
  recurrence: Recurrence,
  from: Date,
  skipFireAt: number | null,
): FireOutlook {
  const first = nextAlarmFire(rings, recurrence, from);
  if (!first) return { next: null, skipped: null };
  if (skipFireAt === null || skipFireAt !== first.at.getTime()) {
    return { next: first, skipped: null };
  }
  return { next: nextAlarmFire(rings, recurrence, first.at), skipped: first };
}
