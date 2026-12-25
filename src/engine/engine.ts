/**
 * A ponte entre o banco do app e o motor nativo que faz o aparelho tocar.
 *
 * O nativo não lê o SQLite do app: o expo-sqlite traz o próprio SQLite compilado, e
 * abrir o mesmo arquivo por outra biblioteca no mesmo processo é uma das receitas
 * conhecidas de corromper o banco (sqlite.org/howtocorrupt.html §2.2). Em vez disso,
 * depois de toda escrita o JS empurra um retrato dos despertadores ([syncEngine]); e o
 * que o nativo decide sozinho — um despertador único que se apagou — volta por uma
 * fila que o JS consome ao abrir ([applyNativeChanges]).
 */
import { asc, eq, inArray } from 'drizzle-orm';
import { useSyncExternalStore } from 'react';

import HoraNative, { type NativeAlarm, type ScheduleResult, type Snooze } from '../../modules/hora-native';
import { UNTITLED_ALARM } from '../core/agendaProjection';
import { db } from '../db/client';
import { alarmRings, alarms, events } from '../db/schema';

/** O retrato de todos os despertadores, do jeito que o motor precisa para tocar. */
export function buildSnapshot(): NativeAlarm[] {
  const alarmRows = db.select().from(alarms).all();
  const ringRows = db.select().from(alarmRings).orderBy(asc(alarmRings.alarmId), asc(alarmRings.position)).all();
  const eventIds = alarmRows.map((a) => a.eventId).filter((id): id is number => id !== null);
  const eventRows = eventIds.length > 0 ? db.select().from(events).where(inArray(events.id, eventIds)).all() : [];
  const eventTitle = new Map(eventRows.map((e) => [e.id, e.title]));
  const ringsOf = new Map<number, NativeAlarm['rings']>();
  for (const r of ringRows) {
    const list = ringsOf.get(r.alarmId) ?? [];
    list.push({ hour: r.hour, minute: r.minute, dayOffset: r.dayOffset, role: r.role });
    ringsOf.set(r.alarmId, list);
  }

  return alarmRows.map((a) => ({
    id: a.id,
    title: (a.eventId !== null ? eventTitle.get(a.eventId) : a.label)?.trim() || UNTITLED_ALARM,
    enabled: a.enabled,
    repeatKind: a.repeatKind,
    daysMask: a.daysMask,
    intervalWeeks: a.intervalWeeks,
    anchorDate: a.anchorDate,
    ordinalMask: a.ordinalMask,
    monthDaysMask: a.monthDaysMask,
    rings: ringsOf.get(a.id) ?? [],
    skipNextFireAt: a.skipNextFireAt,
    soundUri: a.soundUri,
    soundLabel: a.soundLabel,
    volumePercent: a.volumePercent,
    escalateVolume: a.escalateVolume,
    vibrate: a.vibrate,
    snoozeMinutes: a.snoozeMinutes,
    maxSnoozes: a.maxSnoozes,
    eventId: a.eventId,
  }));
}

let lastSchedule: { at: number; results: ScheduleResult[] } | null = null;

/** O que o motor respondeu na última sincronização, para o Diagnóstico conferir. */
export function lastScheduleResults() {
  return lastSchedule;
}

/**
 * Empurra o retrato para o motor, que reagenda tudo. Uma falha aqui não pode impedir a
 * escrita que a causou: o dado está salvo, e a próxima sincronização tenta de novo.
 */
export function syncEngine(): ScheduleResult[] {
  if (!HoraNative.canRing) return [];
  try {
    const results = HoraNative.syncAlarms(buildSnapshot());
    lastSchedule = { at: Date.now(), results };
    refreshSnoozes();
    return results;
  } catch (e) {
    console.warn('Falha ao sincronizar com o motor de alarme', e);
    return [];
  }
}

/**
 * Aplica no banco o que o motor decidiu sozinho. Hoje: o despertador de uma vez só que
 * tocou pela última vez se apaga — não sobra na lista um alarme que nunca mais vai tocar.
 * Devolve `true` se algo mudou.
 */
export function applyNativeChanges(): boolean {
  if (!HoraNative.canRing) return false;
  const changes = HoraNative.consumeChanges();
  const consumed = changes.filter((c) => c.type === 'consumed').map((c) => c.alarmId);
  if (consumed.length === 0) return false;
  // O motor nunca manda o de um evento: ele é parte do evento, que fica na agenda.
  for (const id of consumed) {
    db.delete(alarms).where(eq(alarms.id, id)).run();
  }
  return true;
}

// ------------------------------------------------------------------- sonecas

let snoozes: ReadonlyMap<number, Snooze> = new Map();
const listeners = new Set<() => void>();

export function refreshSnoozes() {
  if (!HoraNative.canRing) return;
  snoozes = new Map(HoraNative.snoozes().map((s) => [s.alarmId, s]));
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** As sonecas em curso, por despertador. Atualiza quando o motor avisa. */
export function useSnoozes(): ReadonlyMap<number, Snooze> {
  return useSyncExternalStore(subscribe, () => snoozes);
}

export function cancelSnooze(alarmId: number) {
  HoraNative.cancelSnooze(alarmId);
  applyNativeChanges();
  refreshSnoozes();
  syncEngine();
}
