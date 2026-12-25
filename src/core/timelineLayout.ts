/**
 * Onde cada item cai na coluna de um dia da agenda.
 *
 * Os itens que se sobrepõem no tempo dividem a largura: cada um ganha uma coluna, e
 * o grupo inteiro usa tantas colunas quanto o maior número de itens simultâneos.
 * Marcadores (despertadores sem duração) entram com uma altura mínima, para nunca
 * ficarem escondidos embaixo de um bloco.
 */
import { addDays, atTime, type LocalDate } from './localDate';
import { itemStart, type AgendaItem } from './agendaProjection';

export const DAY_MINUTES = 24 * 60;

export type PlacedItem = {
  item: AgendaItem;
  /** Minutos desde a meia-noite do dia, já recortados a [0, 1440]. */
  top: number;
  bottom: number;
  column: number;
  columns: number;
  /** O bloco começou num dia anterior / termina num dia seguinte. */
  continuesBefore: boolean;
  continuesAfter: boolean;
};

/**
 * Distribui os itens de [day]. [minSpan] é a altura mínima em minutos de um item:
 * a de um marcador, e a de um bloco curto demais para caber o título.
 */
export function layoutDay(day: LocalDate, items: readonly AgendaItem[], minSpan: number): PlacedItem[] {
  const dayStart = atTime(day, 0, 0).getTime();
  const dayEnd = atTime(addDays(day, 1), 0, 0).getTime();
  const toMinutes = (t: number) => Math.min(DAY_MINUTES, Math.max(0, (t - dayStart) / 60_000));

  const visible = items
    .map((item) => {
      const start = itemStart(item).getTime();
      const end = item.kind === 'block' ? item.end.getTime() : start;
      return { item, start, end };
    })
    .filter(({ start, end, item }) =>
      item.kind === 'block' ? start < dayEnd && end > dayStart : start >= dayStart && start < dayEnd,
    )
    .map(({ item, start, end }) => {
      const top = toMinutes(start);
      return {
        item,
        top,
        bottom: Math.min(DAY_MINUTES, Math.max(toMinutes(end), top + minSpan)),
        continuesBefore: start < dayStart,
        continuesAfter: end > dayEnd,
      };
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);

  const placed: PlacedItem[] = [];
  let cluster: PlacedItem[] = [];
  let clusterBottom = -1;
  let columnBottoms: number[] = [];

  const closeCluster = () => {
    for (const p of cluster) p.columns = columnBottoms.length;
    placed.push(...cluster);
    cluster = [];
    columnBottoms = [];
  };

  for (const v of visible) {
    if (v.top >= clusterBottom && cluster.length > 0) closeCluster();
    // Primeira coluna que já está livre neste horário; senão, uma coluna nova.
    let column = columnBottoms.findIndex((bottom) => bottom <= v.top);
    if (column < 0) column = columnBottoms.length;
    columnBottoms[column] = v.bottom;
    cluster.push({ ...v, column, columns: 0 });
    clusterBottom = Math.max(clusterBottom, v.bottom);
  }
  if (cluster.length > 0) closeCluster();
  return placed;
}
