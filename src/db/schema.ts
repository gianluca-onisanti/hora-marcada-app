import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/**
 * O banco é lido também pelo módulo nativo (Kotlin), que agenda os toques com o app
 * fechado. Nome de tabela, nome de coluna e significado de cada valor são contrato
 * entre os dois lados: mudou aqui, muda em `modules/hora-native`.
 */

export const REPEAT_KINDS = [
  'WEEKLY',
  'WEEK_INTERVAL',
  'MONTHLY_ORDINAL',
  'MONTHLY_DAYS',
  'ONCE',
] as const;
export type RepeatKind = (typeof REPEAT_KINDS)[number];

export const RING_ROLES = ['time', 'event_start', 'event_end'] as const;
export type RingRole = (typeof RING_ROLES)[number];

/** Quantos horários um despertador pode ter. */
export const MAX_RINGS = 3;

/**
 * Campos de recorrência, iguais em despertadores e eventos, com o mesmo significado
 * do `Recurrence.kt` do Alvorada. Em `ONCE`, `anchor_date` guarda a data única.
 */
const recurrenceColumns = () => ({
  repeatKind: text('repeat_kind', { enum: REPEAT_KINDS }).notNull().default('WEEKLY'),
  /** Bit 0 = segunda … bit 6 = domingo. */
  daysMask: integer('days_mask').notNull().default(0),
  intervalWeeks: integer('interval_weeks').notNull().default(2),
  /** ISO `yyyy-MM-dd`. Fase de `WEEK_INTERVAL`, ou a data de `ONCE`. */
  anchorDate: text('anchor_date'),
  /** Bits 0..4 = 1ª a 5ª ocorrência; bit 5 = a última. */
  ordinalMask: integer('ordinal_mask').notNull().default(0),
  /** Bits 0..30 = dias 1..31; bit 31 = último dia do mês. */
  monthDaysMask: integer('month_days_mask').notNull().default(0),
});

export const folders = sqliteTable('folders', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
});

export const events = sqliteTable(
  'events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title').notNull(),
    notes: text('notes'),
    /** Pasta do evento. O despertador dele vai junto (espelha em `alarms.folder_id`). */
    folderId: integer('folder_id').references(() => folders.id, { onDelete: 'set null' }),
    color: text('color'),
    startHour: integer('start_hour').notNull(),
    startMinute: integer('start_minute').notNull(),
    durationMin: integer('duration_min').notNull(),
    ...recurrenceColumns(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [check('events_duration_positive', sql`${t.durationMin} > 0`)],
);

export const alarms = sqliteTable(
  'alarms',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    folderId: integer('folder_id').references(() => folders.id, { onDelete: 'set null' }),
    label: text('label').notNull().default(''),
    /**
     * Preenchido quando o despertador pertence a um evento. Os toques dele são então
     * derivados do evento (início e fim), e a recorrência é a do evento.
     */
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    ...recurrenceColumns(),
    /** `null` = som de alarme padrão do sistema. */
    soundUri: text('sound_uri'),
    soundIsSystem: integer('sound_is_system', { mode: 'boolean' }).notNull().default(true),
    soundLabel: text('sound_label'),
    volumePercent: integer('volume_percent').notNull().default(100),
    escalateVolume: integer('escalate_volume', { mode: 'boolean' }).notNull().default(true),
    vibrate: integer('vibrate', { mode: 'boolean' }).notNull().default(true),
    snoozeMinutes: integer('snooze_minutes').notNull().default(5),
    maxSnoozes: integer('max_snoozes').notNull().default(3),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    /** Epoch ms do único toque a pular ("desligar só a próxima"). Caduca sozinho. */
    skipNextFireAt: integer('skip_next_fire_at'),
    /** Quanto o despertador ocupa na agenda. `null` = só um marcador (o padrão). */
    agendaDurationMin: integer('agenda_duration_min'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('alarms_event_id_unique').on(t.eventId),
    index('alarms_folder_idx').on(t.folderId),
  ],
);

export const alarmRings = sqliteTable(
  'alarm_rings',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    alarmId: integer('alarm_id')
      .notNull()
      .references(() => alarms.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    hour: integer('hour').notNull(),
    minute: integer('minute').notNull(),
    role: text('role', { enum: RING_ROLES }).notNull().default('time'),
    /**
     * Dias depois da data da ocorrência em que o toque acontece: 1 só no fim de um
     * evento que cruza a meia-noite (a recorrência é do dia em que ele começa).
     */
    dayOffset: integer('day_offset').notNull().default(0),
  },
  (t) => [
    uniqueIndex('alarm_rings_position_unique').on(t.alarmId, t.position),
    check('alarm_rings_day_offset_range', sql`${t.dayOffset} BETWEEN 0 AND 1`),
    check('alarm_rings_position_range', sql`${t.position} BETWEEN 0 AND ${sql.raw(String(MAX_RINGS - 1))}`),
  ],
);

/** Estado do toque em curso. Escrito pelo módulo nativo; o JS só lê. */
export const ringState = sqliteTable(
  'ring_state',
  {
    alarmId: integer('alarm_id')
      .notNull()
      .references(() => alarms.id, { onDelete: 'cascade' }),
    ringId: integer('ring_id')
      .notNull()
      .references(() => alarmRings.id, { onDelete: 'cascade' }),
    snoozesUsed: integer('snoozes_used').notNull().default(0),
    snoozedUntil: integer('snoozed_until'),
  },
  (t) => [primaryKey({ columns: [t.alarmId, t.ringId] })],
);

/**
 * Origem e linhagem dos áudios da biblioteca. Lateral de propósito, como no V1: quem
 * sabe quais arquivos existem é o MediaStore; aqui fica só de onde cada um veio.
 */
export const audioClips = sqliteTable('audio_clips', {
  uri: text('uri').primaryKey(),
  sourceUrl: text('source_url'),
  /** O arquivo de onde este corte saiu. Apagar o original não apaga o corte. */
  originalUri: text('original_uri').references((): AnySQLiteColumn => audioClips.uri, {
    onDelete: 'set null',
  }),
  startMs: integer('start_ms'),
  endMs: integer('end_ms'),
});

export type Folder = typeof folders.$inferSelect;
export type Alarm = typeof alarms.$inferSelect;
export type NewAlarm = typeof alarms.$inferInsert;
export type AlarmRing = typeof alarmRings.$inferSelect;
export type CalendarEvent = typeof events.$inferSelect;
export type NewCalendarEvent = typeof events.$inferInsert;
