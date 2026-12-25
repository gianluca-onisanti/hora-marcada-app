import { type Backup, BackupError, backupFileName, parseBackup, reanchorSounds } from '../backupFormat';

const alarm = (over: Partial<Backup['alarms'][number]>): Backup['alarms'][number] =>
  ({
    id: 1,
    folderId: null,
    label: 'Acordar',
    eventId: null,
    repeatKind: 'WEEKLY',
    daysMask: 127,
    intervalWeeks: 2,
    anchorDate: null,
    ordinalMask: 0,
    monthDaysMask: 0,
    soundUri: null,
    soundIsSystem: true,
    soundLabel: null,
    volumePercent: 100,
    escalateVolume: true,
    vibrate: true,
    snoozeMinutes: 5,
    maxSnoozes: 3,
    enabled: true,
    skipNextFireAt: null,
    agendaDurationMin: null,
    createdAt: 0,
    ...over,
  }) as Backup['alarms'][number];

const backup = (alarms: Backup['alarms']): Backup => ({
  app: 'hora-marcada',
  version: 1,
  exportedAt: 0,
  folders: [],
  events: [],
  alarms,
  alarmRings: [],
  audioClips: [],
});

describe('parseBackup', () => {
  it('aceita um backup do app', () => {
    expect(parseBackup(JSON.stringify(backup([alarm({})]))).alarms).toHaveLength(1);
  });
  it('aceita um backup de quando o app se chamava Die Tempus', () => {
    const old = { ...backup([alarm({})]), app: 'die-tempus' };
    expect(parseBackup(JSON.stringify(old)).alarms).toHaveLength(1);
  });
  it('recusa JSON inválido, outro app, versão futura e backup incompleto', () => {
    expect(() => parseBackup('{')).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ app: 'alvorada' }))).toThrow(/não é um backup/);
    expect(() => parseBackup(JSON.stringify({ ...backup([]), version: 99 }))).toThrow(/mais nova/);
    const { events: _, ...partial } = backup([]);
    expect(() => parseBackup(JSON.stringify(partial))).toThrow(/events/);
  });
});

describe('reanchorSounds', () => {
  const library = [
    { uri: 'content://media/9', name: 'Bom dia.m4a' },
    { uri: 'content://media/10', name: 'Sino.mp3' },
    { uri: 'content://media/11', name: 'sino.ogg' },
  ];

  it('mantém o som que ainda existe e o do sistema', () => {
    const b = backup([
      alarm({ id: 1, soundUri: 'content://media/9', soundIsSystem: false, soundLabel: 'Bom dia' }),
      alarm({ id: 2, soundUri: 'content://settings/alarm', soundIsSystem: true, soundLabel: 'Radial' }),
    ]);
    const r = reanchorSounds(b, library);
    expect(r.backup.alarms.map((a) => a.soundUri)).toEqual(['content://media/9', 'content://settings/alarm']);
    expect([r.reanchored, r.missing]).toEqual([0, 0]);
  });

  it('reencontra pelo nome quando a URI mudou de aparelho', () => {
    const r = reanchorSounds(
      backup([alarm({ soundUri: 'content://media/1', soundIsSystem: false, soundLabel: 'Bom dia' })]),
      library,
    );
    expect(r.backup.alarms[0].soundUri).toBe('content://media/9');
    expect(r.reanchored).toBe(1);
  });

  it('não chuta quando dois arquivos têm o mesmo nome', () => {
    const r = reanchorSounds(
      backup([alarm({ soundUri: 'content://media/1', soundIsSystem: false, soundLabel: 'Sino' })]),
      library,
    );
    expect(r.backup.alarms[0].soundUri).toBe('content://media/1');
    expect(r.missing).toBe(1);
  });
});

it('backupFileName leva a data', () => {
  expect(backupFileName(new Date(2026, 11, 24))).toBe('hora-marcada-backup-2026-12-24.json');
});
