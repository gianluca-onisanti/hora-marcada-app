/**
 * Executa `shared/recurrence-fixtures.json` no Jest. Cada arquivo de teste roda os
 * casos de um fuso (ver jest/timezone-environment.js), porque o fuso do `Date` é do
 * processo inteiro e não dá para trocá-lo por caso.
 */
import fixtures from '../../../shared/recurrence-fixtures.json';
import type { RepeatKind } from '../../db/schema';
import { outlook } from '../nextFire';
import { EMPTY_RECURRENCE, matches, type Recurrence } from '../recurrence';

export { fixtures };

/** Os fusos que têm um arquivo de teste rodando os seus casos. */
export const COVERED_ZONES = ['America/Sao_Paulo', 'America/New_York'];

type FixtureRecurrence = Partial<Omit<Recurrence, 'repeatKind'>> & { repeatKind: string };

export function rec(r: FixtureRecurrence): Recurrence {
  return { ...EMPTY_RECURRENCE, ...r, repeatKind: r.repeatKind as RepeatKind };
}

/** "2026-08-05T10:00" no fuso do processo. */
export function local(text: string): Date {
  const [date, time] = text.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
}

export function format(at: Date | undefined | null): string | null {
  if (!at) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}T${p(at.getHours())}:${p(at.getMinutes())}`;
}

/** Registra os testes dos casos de [zone]. Falha se o processo não estiver nele. */
export function runFixtures(zone: string) {
  it('o processo está no fuso esperado', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
  });

  const matchCases = zone === COVERED_ZONES[0] ? fixtures.matches : [];
  if (matchCases.length > 0) {
    describe('matches', () => {
      it.each(matchCases.map((c) => [c.name, c] as const))('%s', (_, c) => {
        const r = rec(c.recurrence);
        for (const date of c.yes) expect([date, matches(r, date)]).toEqual([date, true]);
        for (const date of c.no) expect([date, matches(r, date)]).toEqual([date, false]);
      });
    });
  }

  const fireCases = fixtures.nextFire.filter((c) => c.zone === zone);
  describe('próximo disparo', () => {
    it.each(fireCases.map((c) => [c.name, c] as const))('%s', (_, c) => {
      const skip = 'skipFireAt' in c && c.skipFireAt ? local(c.skipFireAt).getTime() : null;
      const result = outlook(c.rings, rec(c.recurrence), local(c.from), skip);

      expect(format(result.next?.at)).toBe(c.expected);
      if ('expectedRing' in c) expect(result.next?.ringIndex).toBe(c.expectedRing);
      if ('expectedSkipped' in c) expect(format(result.skipped?.at)).toBe(c.expectedSkipped);
    });
  });
}
