/**
 * Contas puras do recorte de áudio: formatar posições, limitar as alças e montar o
 * nome do arquivo novo. Separadas da tela para terem teste.
 */

/** `m:ss`, ou `m:ss.d` com décimos — o ajuste fino é de 100 ms. */
export function formatClip(ms: number, tenths = false): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(safe / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = String(totalSeconds % 60).padStart(2, '0');
  return tenths ? `${m}:${s}.${Math.floor((safe % 1000) / 100)}` : `${m}:${s}`;
}

/** "Bom dia.m4a" → "Bom dia". Só a última extensão, e só se parecer uma. */
export function stripExtension(name: string): string {
  return name.replace(/\.[a-z0-9]{2,4}$/i, '');
}

/** O trecho mais curto que ainda faz sentido como toque. */
export const MIN_CLIP_MS = 1_000;

export type Clip = { startMs: number; endMs: number };

/**
 * Move uma das alças sem deixar o trecho inválido: dentro do arquivo, e com pelo menos
 * [MIN_CLIP_MS] entre começo e fim. A alça que se move empurra contra a outra em vez
 * de atravessá-la.
 */
export function moveHandle(clip: Clip, handle: 'start' | 'end', toMs: number, durationMs: number): Clip {
  const min = Math.min(MIN_CLIP_MS, durationMs);
  if (handle === 'start') {
    const startMs = clamp(Math.round(toMs), 0, clip.endMs - min);
    return { startMs, endMs: clip.endMs };
  }
  const endMs = clamp(Math.round(toMs), clip.startMs + min, durationMs);
  return { startMs: clip.startMs, endMs };
}

/** "Bom dia (0:12–0:40)": o nome padrão do corte diz de onde ele saiu. */
export function clipName(original: string, clip: Clip): string {
  return `${stripExtension(original)} (${formatClip(clip.startMs)}–${formatClip(clip.endMs)})`;
}

/** Um trecho inicial razoável: os primeiros 30 segundos, ou o arquivo inteiro. */
export function initialClip(durationMs: number): Clip {
  return { startMs: 0, endMs: Math.min(durationMs, 30_000) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
