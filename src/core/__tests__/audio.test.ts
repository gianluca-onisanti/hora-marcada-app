import { clipName, formatClip, initialClip, MIN_CLIP_MS, moveHandle, stripExtension } from '../audio';

describe('formatClip', () => {
  it('formata minutos e segundos', () => {
    expect(formatClip(0)).toBe('0:00');
    expect(formatClip(65_000)).toBe('1:05');
  });
  it('mostra décimos no ajuste fino', () => {
    expect(formatClip(12_345, true)).toBe('0:12.3');
  });
  it('não fica negativo', () => {
    expect(formatClip(-500)).toBe('0:00');
  });
});

describe('stripExtension', () => {
  it('tira só a última extensão', () => {
    expect(stripExtension('Bom dia.m4a')).toBe('Bom dia');
    expect(stripExtension('v1.2 final.mp3')).toBe('v1.2 final');
  });
  it('deixa nomes sem extensão em paz', () => {
    expect(stripExtension('Bom dia')).toBe('Bom dia');
  });
});

describe('moveHandle', () => {
  const clip = { startMs: 10_000, endMs: 20_000 };

  it('move o começo dentro dos limites', () => {
    expect(moveHandle(clip, 'start', 5_000, 60_000)).toEqual({ startMs: 5_000, endMs: 20_000 });
    expect(moveHandle(clip, 'start', -3_000, 60_000)).toEqual({ startMs: 0, endMs: 20_000 });
  });

  it('o começo empurra contra o fim em vez de atravessá-lo', () => {
    expect(moveHandle(clip, 'start', 25_000, 60_000)).toEqual({ startMs: 20_000 - MIN_CLIP_MS, endMs: 20_000 });
  });

  it('o fim não passa do arquivo nem do começo', () => {
    expect(moveHandle(clip, 'end', 90_000, 60_000)).toEqual({ startMs: 10_000, endMs: 60_000 });
    expect(moveHandle(clip, 'end', 0, 60_000)).toEqual({ startMs: 10_000, endMs: 10_000 + MIN_CLIP_MS });
  });

  it('arquivo mais curto que o trecho mínimo ainda tem um trecho válido', () => {
    expect(moveHandle({ startMs: 0, endMs: 500 }, 'end', 100, 500)).toEqual({ startMs: 0, endMs: 500 });
  });
});

describe('initialClip e clipName', () => {
  it('começa nos primeiros 30 s, ou no arquivo inteiro', () => {
    expect(initialClip(120_000)).toEqual({ startMs: 0, endMs: 30_000 });
    expect(initialClip(8_000)).toEqual({ startMs: 0, endMs: 8_000 });
  });
  it('o nome diz de onde o corte saiu', () => {
    expect(clipName('Bom dia.m4a', { startMs: 12_000, endMs: 40_000 })).toBe('Bom dia (0:12–0:40)');
  });
});
