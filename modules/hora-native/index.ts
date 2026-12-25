import { type EventSubscription, NativeModule, requireOptionalNativeModule } from 'expo';

/** O retrato de um despertador que o motor nativo guarda para tocar sem o JS. */
export type NativeAlarm = {
  id: number;
  title: string;
  enabled: boolean;
  repeatKind: string;
  daysMask: number;
  intervalWeeks: number;
  anchorDate: string | null;
  ordinalMask: number;
  monthDaysMask: number;
  rings: { hour: number; minute: number; dayOffset: number; role: string }[];
  skipNextFireAt: number | null;
  soundUri: string | null;
  soundLabel: string | null;
  volumePercent: number;
  escalateVolume: boolean;
  vibrate: boolean;
  snoozeMinutes: number;
  maxSnoozes: number;
  eventId: number | null;
};

/** O que o motor agendou: o JS confere contra a própria conta no Diagnóstico. */
export type ScheduleResult = {
  alarmId: number;
  nextFireAt: number | null;
  ringIndex: number | null;
  skippedAt: number | null;
};

export type NativeChange = { type: 'consumed'; alarmId: number; at: number };

export type Snooze = { alarmId: number; until: number; snoozesUsed: number; ringIndex: number };

export type SystemChecks = {
  exactAlarm: boolean;
  notifications: boolean;
  fullScreenIntent: boolean;
  alarmChannel: boolean;
  batteryUnrestricted: boolean;
  alarmVolume: number;
  alarmVolumeMax: number;
  manufacturer: string;
  model: string;
  sdk: number;
  systemNextAlarmAt: number | null;
  systemNextAlarmIsOurs: boolean;
};

export type SettingKind =
  | 'exactAlarm'
  | 'notifications'
  | 'fullScreenIntent'
  | 'alarmChannel'
  | 'batteryUnrestricted'
  | 'alarmVolume'
  | 'app';

export type RemoteAudio = {
  streamUrl: string;
  title: string;
  durationMs: number;
  mimeType: string;
  extension: string;
  bitrateKbps: number | null;
  sourceUrl: string;
};

export type DownloadState = 'queued' | 'running' | 'succeeded' | 'failed' | 'unknown';

export type DownloadEvent = {
  id: string;
  state: DownloadState;
  progress: number | null;
  uri: string | null;
  error: string | null;
};

export type LibraryFile = {
  uri: string;
  name: string;
  durationMs: number;
  sizeBytes: number;
  addedAt: number;
  sourceUrl: string | null;
  sourceTitle: string | null;
};

export type PreviewEvent = { playing: boolean; positionMs?: number };

export type SystemSound = { uri: string; title: string };

type Events = {
  onChange(event: { kind: string }): void;
  onDownload(event: DownloadEvent): void;
  onPreview(event: PreviewEvent): void;
};

declare class HoraNativeModule extends NativeModule<Events> {
  ping(): string;
  syncAlarms(json: string): ScheduleResult[];
  rescheduleAll(): ScheduleResult[];
  consumeChanges(): NativeChange[];
  snoozes(): Snooze[];
  cancelSnooze(alarmId: number): void;
  ringingAlarmId(): number | null;
  testAlarm(delaySeconds: number): number;
  systemChecks(): SystemChecks;
  openSetting(kind: SettingKind): void;
  systemSounds(): SystemSound[];
  libraryFolder(): string;
  resolveUrl(url: string): Promise<RemoteAudio>;
  startDownload(streamUrl: string, fileName: string, mimeType: string, sourceUrl: string, sourceTitle: string): string;
  downloadStatus(id: string): Promise<DownloadEvent>;
  cancelDownload(id: string): void;
  listLibrary(): Promise<LibraryFile[]>;
  waveform(uri: string, buckets: number): Promise<number[]>;
  previewPlay(uri: string, fromMs: number, toMs: number | null, loop: boolean): Promise<boolean>;
  previewStop(): void;
  trim(uri: string, startMs: number, endMs: number, name: string): Promise<{ uri: string; name: string }>;
  renameAudio(uri: string, name: string): Promise<string>;
  deleteAudio(uri: string): Promise<boolean>;
  checkSounds(uris: string[]): Promise<Record<string, boolean>>;
}

/**
 * `requireOptional` em vez de `require`: no Jest e num JS servido para um build antigo
 * o módulo não existe (ou existe sem o motor), e isso não deve derrubar o app.
 */
const native = requireOptionalNativeModule<HoraNativeModule>('HoraNative');

/** O motor de alarme existe neste build? Um APK de antes da Fase 3 só tem `ping`. */
const hasEngine = typeof native?.syncAlarms === 'function';

function engine(): HoraNativeModule {
  if (!native || !hasEngine) throw new Error('O motor nativo não está neste build do app.');
  return native;
}

const HoraNative = {
  ping: (): string => native?.ping() ?? 'ausente',

  /** `false` em build sem o motor: os despertadores não tocam, e a lista avisa. */
  canRing: hasEngine,

  syncAlarms: (alarms: NativeAlarm[]): ScheduleResult[] =>
    hasEngine ? engine().syncAlarms(JSON.stringify(alarms)) : [],
  rescheduleAll: (): ScheduleResult[] => (hasEngine ? engine().rescheduleAll() : []),
  consumeChanges: (): NativeChange[] => (hasEngine ? engine().consumeChanges() : []),
  snoozes: (): Snooze[] => (hasEngine ? engine().snoozes() : []),
  cancelSnooze: (alarmId: number) => engine().cancelSnooze(alarmId),
  ringingAlarmId: (): number | null => (hasEngine ? engine().ringingAlarmId() : null),
  testAlarm: (delaySeconds: number): number => engine().testAlarm(delaySeconds),
  systemChecks: (): SystemChecks | null => (hasEngine ? engine().systemChecks() : null),
  openSetting: (kind: SettingKind) => engine().openSetting(kind),
  systemSounds: (): SystemSound[] => (hasEngine ? engine().systemSounds() : []),

  libraryFolder: (): string => (hasEngine ? engine().libraryFolder() : 'Music/HoraMarcada'),
  resolveUrl: (url: string) => engine().resolveUrl(url),
  startDownload: (audio: RemoteAudio, fileName: string): string =>
    engine().startDownload(audio.streamUrl, fileName, audio.mimeType, audio.sourceUrl, audio.title),
  downloadStatus: (id: string) => engine().downloadStatus(id),
  cancelDownload: (id: string) => engine().cancelDownload(id),
  listLibrary: (): Promise<LibraryFile[]> => (hasEngine ? engine().listLibrary() : Promise.resolve([])),
  waveform: (uri: string, buckets: number) => engine().waveform(uri, buckets),
  previewPlay: (uri: string, fromMs = 0, toMs: number | null = null, loop = false) =>
    engine().previewPlay(uri, fromMs, toMs, loop),
  previewStop: () => {
    if (hasEngine) engine().previewStop();
  },
  trim: (uri: string, startMs: number, endMs: number, name: string) => engine().trim(uri, startMs, endMs, name),
  renameAudio: (uri: string, name: string) => engine().renameAudio(uri, name),
  deleteAudio: (uri: string) => engine().deleteAudio(uri),
  checkSounds: (uris: string[]): Promise<Record<string, boolean>> =>
    hasEngine && uris.length > 0 ? engine().checkSounds(uris) : Promise.resolve({}),

  addListener<E extends keyof Events>(event: E, listener: Events[E]): EventSubscription {
    if (!native || !hasEngine) return { remove: () => {} };
    return native.addListener(event, listener);
  },
};

export default HoraNative;
