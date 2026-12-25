/**
 * O formato do arquivo de backup e o que dá para fazer com ele sem tocar no banco:
 * validar, re-ancorar os sons e dar nome ao arquivo. Separado de backup.ts para ter
 * teste sem SQLite.
 */
import { stripExtension } from '../core/audio';
import type { alarmRings, alarms, audioClips, events, folders } from './schema';

export const BACKUP_APP = 'hora-marcada';
/**
 * O app se chamava Die Tempus: um backup feito antes da troca de nome é o caminho para
 * levar os dados para a instalação nova (o ID do pacote mudou, então é outro app).
 */
const LEGACY_BACKUP_APPS: readonly string[] = ['die-tempus'];
export const BACKUP_VERSION = 1;

export type Backup = {
  app: string;
  version: number;
  exportedAt: number;
  folders: (typeof folders.$inferSelect)[];
  events: (typeof events.$inferSelect)[];
  alarms: (typeof alarms.$inferSelect)[];
  alarmRings: (typeof alarmRings.$inferSelect)[];
  audioClips: (typeof audioClips.$inferSelect)[];
};

export class BackupError extends Error {}

/** Confere a forma do arquivo antes de apagar qualquer coisa. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('Esse arquivo não é um JSON válido.');
  }
  const b = data as Partial<Backup>;
  if (!b || typeof b !== 'object' || (b.app !== BACKUP_APP && !LEGACY_BACKUP_APPS.includes(String(b.app)))) {
    throw new BackupError('Esse arquivo não é um backup do Hora Marcada.');
  }
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) {
    throw new BackupError('Esse backup é de uma versão mais nova do app. Atualize o app antes de restaurar.');
  }
  for (const key of ['folders', 'events', 'alarms', 'alarmRings', 'audioClips'] as const) {
    if (!Array.isArray(b[key])) throw new BackupError(`O backup está incompleto (faltou "${key}").`);
  }
  return b as Backup;
}

/**
 * Os sons apontam para URIs do MediaStore, que mudam de um aparelho (ou de uma
 * reinstalação) para outro. Na restauração, um som cuja URI não existe mais é
 * re-ancorado pelo nome num arquivo da biblioteca atual, quando houver um só igual.
 */
export function reanchorSounds(
  backup: Backup,
  library: { uri: string; name: string }[],
): { backup: Backup; reanchored: number; missing: number } {
  const known = new Set(library.map((f) => f.uri));
  const byName = new Map<string, string[]>();
  for (const f of library) {
    const key = stripExtension(f.name).toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), f.uri]);
  }

  let reanchored = 0;
  let missing = 0;
  const fixed = backup.alarms.map((a) => {
    if (a.soundIsSystem || !a.soundUri || known.has(a.soundUri)) return a;
    const candidates = a.soundLabel ? byName.get(a.soundLabel.toLowerCase()) : undefined;
    if (candidates?.length === 1) {
      reanchored++;
      return { ...a, soundUri: candidates[0] };
    }
    missing++;
    return a;
  });
  return { backup: { ...backup, alarms: fixed }, reanchored, missing };
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `hora-marcada-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}
