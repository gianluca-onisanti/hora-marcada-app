/**
 * Leitura e escrita de despertadores, eventos e pastas.
 *
 * Toda escrita passa por aqui e termina em [afterWrite], que é onde o motor nativo
 * recebe o retrato novo e reagenda. Os hooks `use*` reexecutam a consulta sozinhos
 * quando as tabelas mudam (`enableChangeListener` em client.ts).
 */
import { asc, eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite/query';
import { useMemo } from 'react';

import type { AlarmWithRings } from '../core/agendaProjection';
import {
  alarmRings as ringsOfAlarmDraft,
  eventRings,
  type AlarmDraft,
  type EventDraft,
  type RingSettings,
} from '../core/drafts';
import type { Recurrence } from '../core/recurrence';
import { syncEngine } from '../engine/engine';
import { db } from './client';
import { alarmRings, alarms, audioClips, events, folders, type AlarmRing } from './schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function recurrenceColumns(r: Recurrence) {
  return {
    repeatKind: r.repeatKind,
    daysMask: r.daysMask,
    intervalWeeks: r.intervalWeeks,
    anchorDate: r.anchorDate,
    ordinalMask: r.ordinalMask,
    monthDaysMask: r.monthDaysMask,
  };
}

function ringSettingsColumns(s: RingSettings) {
  return {
    soundUri: s.soundUri,
    soundIsSystem: s.soundIsSystem,
    soundLabel: s.soundLabel,
    volumePercent: s.volumePercent,
    escalateVolume: s.escalateVolume,
    vibrate: s.vibrate,
    snoozeMinutes: s.snoozeMinutes,
    maxSnoozes: s.maxSnoozes,
  };
}

function replaceRings(tx: Tx, alarmId: number, rings: ReturnType<typeof ringsOfAlarmDraft>) {
  tx.delete(alarmRings).where(eq(alarmRings.alarmId, alarmId)).run();
  if (rings.length > 0) tx.insert(alarmRings).values(rings.map((r) => ({ ...r, alarmId }))).run();
}

/** Empurra o retrato novo para o motor nativo, que reagenda os toques. */
function afterWrite() {
  syncEngine();
}

// ------------------------------------------------------------------ despertadores

export function saveAlarm(draft: AlarmDraft): number {
  const values = {
    label: draft.label.trim(),
    folderId: draft.folderId,
    ...recurrenceColumns(draft.recurrence),
    ...ringSettingsColumns(draft),
    enabled: draft.enabled,
    agendaDurationMin: draft.agendaDurationMin,
  };
  const id = db.transaction((tx) => {
    // Sumiu enquanto o editor estava aberto (o de toque único se apaga sozinho depois
    // de tocar): quem salvou quer o despertador, então ele volta como novo. Sem isso, os
    // horários apontariam para uma linha que não existe e a escrita inteira falharia.
    const updated =
      draft.id === null
        ? undefined
        : tx.update(alarms).set(values).where(eq(alarms.id, draft.id)).returning({ id: alarms.id }).get();
    const alarmId =
      updated?.id ?? tx.insert(alarms).values({ ...values, createdAt: Date.now() }).returning({ id: alarms.id }).get().id;
    replaceRings(tx, alarmId, ringsOfAlarmDraft(draft));
    return alarmId;
  });
  afterWrite();
  return id;
}

export function deleteAlarm(id: number) {
  db.delete(alarms).where(eq(alarms.id, id)).run();
  afterWrite();
}

/** Desligar totalmente / religar. Religar descarta um pulo que tenha ficado para trás. */
export function setAlarmEnabled(id: number, enabled: boolean) {
  db.update(alarms).set({ enabled, skipNextFireAt: null }).where(eq(alarms.id, id)).run();
  afterWrite();
}

/** "Desligar só a próxima": guarda o instante do toque pulado. `null` desfaz o pulo. */
export function setSkipNext(id: number, fireAt: number | null) {
  db.update(alarms).set({ skipNextFireAt: fireAt }).where(eq(alarms.id, id)).run();
  afterWrite();
}

// ------------------------------------------------------------------------- eventos

export function saveEvent(draft: EventDraft): number {
  const values = {
    title: draft.title.trim(),
    notes: draft.notes.trim() || null,
    color: draft.color,
    folderId: draft.folderId,
    startHour: draft.start.hour,
    startMinute: draft.start.minute,
    durationMin: draft.durationMin,
    ...recurrenceColumns(draft.recurrence),
  };
  const rings = eventRings(draft);

  const id = db.transaction((tx) => {
    // Como no despertador: apagado enquanto o editor estava aberto, volta como novo.
    const updated =
      draft.id === null
        ? undefined
        : tx.update(events).set(values).where(eq(events.id, draft.id)).returning({ id: events.id }).get();
    const eventId =
      updated?.id ?? tx.insert(events).values({ ...values, createdAt: Date.now() }).returning({ id: events.id }).get().id;

    const existing = tx.select({ id: alarms.id }).from(alarms).where(eq(alarms.eventId, eventId)).get();
    if (rings.length === 0) {
      if (existing) tx.delete(alarms).where(eq(alarms.id, existing.id)).run();
      return eventId;
    }

    // O despertador do evento herda a recorrência dele, e os toques saem do início e
    // do fim: nada disso é editável à parte.
    const alarmValues = {
      label: '',
      eventId,
      folderId: draft.folderId,
      ...recurrenceColumns(draft.recurrence),
      ...ringSettingsColumns(draft.ringSettings),
      enabled: draft.alarmEnabled,
      agendaDurationMin: null,
    };
    let alarmId = existing?.id;
    if (alarmId === undefined) {
      alarmId = tx
        .insert(alarms)
        .values({ ...alarmValues, createdAt: Date.now() })
        .returning({ id: alarms.id })
        .get().id;
    } else {
      tx.update(alarms).set(alarmValues).where(eq(alarms.id, alarmId)).run();
    }
    replaceRings(tx, alarmId, rings);
    return eventId;
  });
  afterWrite();
  return id;
}

/** Apaga o evento e, em cascata, o despertador dele. */
export function deleteEvent(id: number) {
  db.delete(events).where(eq(events.id, id)).run();
  afterWrite();
}

// -------------------------------------------------------------------------- pastas

export function createFolder(name: string): number {
  const position = db.select({ id: folders.id }).from(folders).all().length;
  return db.insert(folders).values({ name: name.trim(), position }).returning({ id: folders.id }).get().id;
}

// -------------------------------------------------------------------- áudio

export type ClipLineage = typeof audioClips.$inferSelect;

/**
 * Registra de onde um corte saiu. O original ganha uma linha também (se ainda não
 * tiver), porque a linhagem aponta para ele por chave estrangeira.
 */
export function recordClip(clip: { uri: string; originalUri: string; sourceUrl: string | null; startMs: number; endMs: number }) {
  db.transaction((tx) => {
    tx.insert(audioClips)
      .values({ uri: clip.originalUri, sourceUrl: clip.sourceUrl })
      .onConflictDoNothing()
      .run();
    tx.insert(audioClips)
      .values(clip)
      .onConflictDoUpdate({ target: audioClips.uri, set: clip })
      .run();
  });
}

/** O arquivo sumiu: a linhagem dele vai junto, e os cortes dele ficam órfãos (set null). */
export function forgetClip(uri: string) {
  db.delete(audioClips).where(eq(audioClips.uri, uri)).run();
}

export function useClipLineage(): ReadonlyMap<string, ClipLineage> {
  const { data } = useLiveQuery(db.select().from(audioClips));
  return useMemo(() => new Map((data ?? []).map((c) => [c.uri, c])), [data]);
}

/** Pastas: renomear e apagar. Os despertadores de uma pasta apagada ficam "Sem pasta". */
export function renameFolder(id: number, name: string) {
  db.update(folders).set({ name: name.trim() }).where(eq(folders.id, id)).run();
}

export function deleteFolder(id: number) {
  db.delete(folders).where(eq(folders.id, id)).run();
}

// -------------------------------------------------------------------------- leitura

function groupRings(rings: AlarmRing[]): Map<number, AlarmRing[]> {
  const byAlarm = new Map<number, AlarmRing[]>();
  for (const ring of rings) {
    const list = byAlarm.get(ring.alarmId) ?? [];
    list.push(ring);
    byAlarm.set(ring.alarmId, list);
  }
  for (const list of byAlarm.values()) list.sort((a, b) => a.position - b.position);
  return byAlarm;
}

export function useAlarms(): AlarmWithRings[] {
  const { data: alarmRows } = useLiveQuery(db.select().from(alarms).orderBy(asc(alarms.createdAt)));
  const { data: ringRows } = useLiveQuery(db.select().from(alarmRings));
  return useMemo(() => {
    const byAlarm = groupRings(ringRows ?? []);
    return (alarmRows ?? []).map((a) => ({ ...a, rings: byAlarm.get(a.id) ?? [] }));
  }, [alarmRows, ringRows]);
}

export function useEvents() {
  return useLiveQuery(db.select().from(events).orderBy(asc(events.startHour), asc(events.startMinute))).data ?? [];
}

export function useFolders() {
  return useLiveQuery(db.select().from(folders).orderBy(asc(folders.position))).data ?? [];
}

export function getAlarm(id: number): AlarmWithRings | null {
  const alarm = db.select().from(alarms).where(eq(alarms.id, id)).get();
  if (!alarm) return null;
  const rings = db.select().from(alarmRings).where(eq(alarmRings.alarmId, id)).orderBy(asc(alarmRings.position)).all();
  return { ...alarm, rings };
}

export function getEvent(id: number) {
  const event = db.select().from(events).where(eq(events.id, id)).get();
  if (!event) return null;
  const alarm = db.select().from(alarms).where(eq(alarms.eventId, id)).get() ?? null;
  const rings = alarm
    ? db.select().from(alarmRings).where(eq(alarmRings.alarmId, alarm.id)).orderBy(asc(alarmRings.position)).all()
    : [];
  return { event, alarm, rings };
}
