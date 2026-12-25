/**
 * Backup em JSON: tudo o que o usuário criou — pastas, eventos, despertadores e os
 * toques deles, e a linhagem dos sons. Os arquivos de áudio em si ficam de fora: moram
 * em Music/HoraMarcada, sobrevivem à desinstalação e se copiam como qualquer arquivo.
 *
 * Restaurar **substitui** tudo. Mesclar dois conjuntos de despertadores produziria
 * duplicatas tocando juntas, que é pior do que qualquer perda.
 */
import { eq } from 'drizzle-orm';

import { BACKUP_APP, BACKUP_VERSION, type Backup } from './backupFormat';
import { db } from './client';
import { alarmRings, alarms, audioClips, events, folders } from './schema';

export * from './backupFormat';

export function exportBackup(now = Date.now()): Backup {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now,
    folders: db.select().from(folders).all(),
    events: db.select().from(events).all(),
    alarms: db.select().from(alarms).all(),
    alarmRings: db.select().from(alarmRings).all(),
    audioClips: db.select().from(audioClips).all(),
  };
}

/** Troca tudo pelo conteúdo do backup, numa transação só: ou entra tudo, ou nada. */
export function restoreBackup(backup: Backup) {
  db.transaction((tx) => {
    tx.delete(alarmRings).run();
    tx.delete(alarms).run();
    tx.delete(events).run();
    tx.delete(folders).run();
    tx.delete(audioClips).run();

    if (backup.folders.length) tx.insert(folders).values(backup.folders).run();
    if (backup.events.length) tx.insert(events).values(backup.events).run();
    if (backup.alarms.length) tx.insert(alarms).values(backup.alarms).run();
    if (backup.alarmRings.length) tx.insert(alarmRings).values(backup.alarmRings).run();
    // A linhagem aponta para outras linhas por chave estrangeira, e um corte pode vir
    // de outro corte: entra tudo sem pai, e os pais são ligados depois.
    if (backup.audioClips.length) {
      tx.insert(audioClips)
        .values(backup.audioClips.map((c) => ({ ...c, originalUri: null })))
        .run();
      const uris = new Set(backup.audioClips.map((c) => c.uri));
      for (const c of backup.audioClips) {
        if (c.originalUri && uris.has(c.originalUri)) {
          tx.update(audioClips).set({ originalUri: c.originalUri }).where(eq(audioClips.uri, c.uri)).run();
        }
      }
    }
  });
}

