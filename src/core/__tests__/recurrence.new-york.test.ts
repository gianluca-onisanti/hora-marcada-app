/**
 * @jest-environment ./jest/timezone-environment.js
 * @jest-environment-options {"timezone": "America/New_York"}
 *
 * São Paulo não tem mais horário de verão; Nova York tem, e é onde dá para provar que
 * o horário que não existe no dia da mudança é empurrado para frente.
 */
import { addDays } from '../localDate';
import { runFixtures } from '../testing/fixtures';

describe('casos compartilhados (Nova York)', () => {
  runFixtures('America/New_York');
});

describe('localDate', () => {
  it('soma dias atravessando o horário de verão sem perder nem repetir um dia', () => {
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });
});
