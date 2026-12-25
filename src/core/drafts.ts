/**
 * O que os editores de despertador e de evento manipulam, as regras que um rascunho
 * precisa cumprir para ser salvo, e a tradução dele para as linhas do banco.
 *
 * Puro: o repositório só grava o que sai daqui.
 */
import { MAX_RINGS, type Alarm, type AlarmRing, type CalendarEvent, type RingRole } from '../db/schema';
import { today, type LocalDate } from './localDate';
import { canFire, DayMask, once, recurrenceOf, weekly, type Recurrence } from './recurrence';

export type Time = { hour: number; minute: number };

/** Como o despertador toca. Igual para um despertador avulso e para o de um evento. */
export type RingSettings = {
  soundUri: string | null;
  soundIsSystem: boolean;
  soundLabel: string | null;
  volumePercent: number;
  escalateVolume: boolean;
  vibrate: boolean;
  snoozeMinutes: number;
  maxSnoozes: number;
};

export type AlarmDraft = RingSettings & {
  id: number | null;
  label: string;
  folderId: number | null;
  recurrence: Recurrence;
  times: Time[];
  enabled: boolean;
  /** `null` = só um marcador na agenda (o padrão). */
  agendaDurationMin: number | null;
};

export type EventDraft = {
  id: number | null;
  title: string;
  notes: string;
  color: string | null;
  folderId: number | null;
  recurrence: Recurrence;
  start: Time;
  durationMin: number;
  startAlarm: boolean;
  endAlarm: boolean;
  /** Ligado/desligado do despertador do evento, como na aba Despertadores. */
  alarmEnabled: boolean;
  ringSettings: RingSettings;
};

/** Faixas dos sliders do editor. */
export const VOLUME_RANGE = { min: 1, max: 100 } as const;
export const SNOOZE_MINUTES_RANGE = { min: 1, max: 60 } as const;
export const MAX_SNOOZES_RANGE = { min: 0, max: 10 } as const;
export const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120] as const;
/** Um evento dura no máximo um dia: o fim cai, no pior caso, no dia seguinte. */
export const MAX_EVENT_MINUTES = 24 * 60;

export const DEFAULT_RING_SETTINGS: RingSettings = {
  soundUri: null,
  soundIsSystem: true,
  soundLabel: null,
  volumePercent: 100,
  escalateVolume: true,
  vibrate: true,
  snoozeMinutes: 5,
  maxSnoozes: 3,
};

export function newAlarmDraft(): AlarmDraft {
  return {
    ...DEFAULT_RING_SETTINGS,
    id: null,
    label: '',
    folderId: null,
    recurrence: weekly(DayMask.EVERY_DAY),
    times: [{ hour: 7, minute: 0 }],
    enabled: true,
    agendaDurationMin: null,
  };
}

export function newEventDraft(date: LocalDate = today()): EventDraft {
  return {
    id: null,
    title: '',
    notes: '',
    color: null,
    folderId: null,
    recurrence: once(date),
    start: { hour: 9, minute: 0 },
    durationMin: 60,
    startAlarm: false,
    endAlarm: false,
    alarmEnabled: true,
    ringSettings: { ...DEFAULT_RING_SETTINGS },
  };
}

export function ringSettingsOf(alarm: Alarm): RingSettings {
  return {
    soundUri: alarm.soundUri,
    soundIsSystem: alarm.soundIsSystem,
    soundLabel: alarm.soundLabel,
    volumePercent: alarm.volumePercent,
    escalateVolume: alarm.escalateVolume,
    vibrate: alarm.vibrate,
    snoozeMinutes: alarm.snoozeMinutes,
    maxSnoozes: alarm.maxSnoozes,
  };
}

export function alarmDraftOf(alarm: Alarm, rings: AlarmRing[]): AlarmDraft {
  return {
    ...ringSettingsOf(alarm),
    id: alarm.id,
    label: alarm.label,
    folderId: alarm.folderId,
    recurrence: recurrenceOf(alarm),
    times: [...rings].sort((a, b) => a.position - b.position).map(({ hour, minute }) => ({ hour, minute })),
    enabled: alarm.enabled,
    agendaDurationMin: alarm.agendaDurationMin,
  };
}

export function eventDraftOf(event: CalendarEvent, alarm: Alarm | null, rings: AlarmRing[]): EventDraft {
  return {
    id: event.id,
    title: event.title,
    notes: event.notes ?? '',
    color: event.color,
    folderId: event.folderId,
    recurrence: recurrenceOf(event),
    start: { hour: event.startHour, minute: event.startMinute },
    durationMin: event.durationMin,
    startAlarm: rings.some((r) => r.role === 'event_start'),
    endAlarm: rings.some((r) => r.role === 'event_end'),
    alarmEnabled: alarm?.enabled ?? true,
    ringSettings: alarm ? ringSettingsOf(alarm) : { ...DEFAULT_RING_SETTINGS },
  };
}

const minutesOf = (t: Time) => t.hour * 60 + t.minute;

/** Problemas que impedem salvar, em português, para mostrar na tela. Vazio = pode salvar. */
export function validateAlarm(draft: AlarmDraft): string[] {
  const errors: string[] = [];
  if (draft.times.length === 0) errors.push('Adicione pelo menos um horário.');
  if (draft.times.length > MAX_RINGS) errors.push(`Um despertador tem no máximo ${MAX_RINGS} horários.`);
  if (new Set(draft.times.map(minutesOf)).size !== draft.times.length) {
    errors.push('Dois horários iguais: cada toque precisa de um horário diferente.');
  }
  if (!canFire(draft.recurrence)) errors.push(recurrenceError(draft.recurrence));
  if (draft.agendaDurationMin !== null && draft.agendaDurationMin <= 0) {
    errors.push('A duração na agenda precisa ser maior que zero.');
  }
  return errors;
}

export function validateEvent(draft: EventDraft): string[] {
  const errors: string[] = [];
  if (!draft.title.trim()) errors.push('Dê um título ao evento.');
  if (draft.durationMin <= 0) errors.push('A duração precisa ser maior que zero.');
  if (draft.durationMin > MAX_EVENT_MINUTES) errors.push('Um evento dura no máximo 24 horas.');
  if (!canFire(draft.recurrence)) errors.push(recurrenceError(draft.recurrence));
  return errors;
}

function recurrenceError(r: Recurrence): string {
  switch (r.repeatKind) {
    case 'ONCE':
      return 'Escolha a data.';
    case 'MONTHLY_DAYS':
      return 'Escolha pelo menos um dia do mês.';
    case 'MONTHLY_ORDINAL':
      return 'Escolha o dia da semana e qual ocorrência dele no mês.';
    default:
      return 'Escolha pelo menos um dia da semana.';
  }
}

export type RingRow = Pick<AlarmRing, 'position' | 'hour' | 'minute' | 'role' | 'dayOffset'>;

/** Os toques de um despertador avulso, em ordem de horário. */
export function alarmRings(draft: AlarmDraft): RingRow[] {
  return [...draft.times]
    .sort((a, b) => minutesOf(a) - minutesOf(b))
    .map((t, position) => ({ position, hour: t.hour, minute: t.minute, role: 'time', dayOffset: 0 }));
}

/** Quando o evento termina: hora do relógio e se cai no dia seguinte. */
export function eventEnd(start: Time, durationMin: number): Time & { dayOffset: number } {
  const total = minutesOf(start) + durationMin;
  return {
    hour: Math.floor(total / 60) % 24,
    minute: total % 60,
    dayOffset: Math.floor(total / (24 * 60)),
  };
}

/**
 * Os toques do despertador de um evento, derivados dele: início e/ou fim. Ao salvar o
 * evento, os toques são regravados daqui; nunca editados à parte.
 */
export function eventRings(draft: EventDraft): RingRow[] {
  const rings: Omit<RingRow, 'position'>[] = [];
  if (draft.startAlarm) {
    rings.push({ hour: draft.start.hour, minute: draft.start.minute, role: 'event_start', dayOffset: 0 });
  }
  if (draft.endAlarm) {
    const end = eventEnd(draft.start, draft.durationMin);
    rings.push({ hour: end.hour, minute: end.minute, role: 'event_end' as RingRole, dayOffset: end.dayOffset });
  }
  return rings.map((r, position) => ({ ...r, position }));
}

export function formatTime({ hour, minute }: Time): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** "30 min", "1 h", "1 h 30". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}
