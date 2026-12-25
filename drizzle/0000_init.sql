CREATE TABLE `alarm_rings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`alarm_id` integer NOT NULL,
	`position` integer NOT NULL,
	`hour` integer NOT NULL,
	`minute` integer NOT NULL,
	`role` text DEFAULT 'time' NOT NULL,
	FOREIGN KEY (`alarm_id`) REFERENCES `alarms`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "alarm_rings_position_range" CHECK("alarm_rings"."position" BETWEEN 0 AND 2)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alarm_rings_position_unique` ON `alarm_rings` (`alarm_id`,`position`);--> statement-breakpoint
CREATE TABLE `alarms` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`folder_id` integer,
	`label` text DEFAULT '' NOT NULL,
	`event_id` integer,
	`repeat_kind` text DEFAULT 'WEEKLY' NOT NULL,
	`days_mask` integer DEFAULT 0 NOT NULL,
	`interval_weeks` integer DEFAULT 2 NOT NULL,
	`anchor_date` text,
	`ordinal_mask` integer DEFAULT 0 NOT NULL,
	`month_days_mask` integer DEFAULT 0 NOT NULL,
	`sound_uri` text,
	`sound_is_system` integer DEFAULT true NOT NULL,
	`sound_label` text,
	`volume_percent` integer DEFAULT 100 NOT NULL,
	`escalate_volume` integer DEFAULT true NOT NULL,
	`vibrate` integer DEFAULT true NOT NULL,
	`snooze_minutes` integer DEFAULT 5 NOT NULL,
	`max_snoozes` integer DEFAULT 3 NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`skip_next_fire_at` integer,
	`agenda_duration_min` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`folder_id`) REFERENCES `folders`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alarms_event_id_unique` ON `alarms` (`event_id`);--> statement-breakpoint
CREATE INDEX `alarms_folder_idx` ON `alarms` (`folder_id`);--> statement-breakpoint
CREATE TABLE `audio_clips` (
	`uri` text PRIMARY KEY NOT NULL,
	`source_url` text,
	`original_uri` text,
	`start_ms` integer,
	`end_ms` integer,
	FOREIGN KEY (`original_uri`) REFERENCES `audio_clips`(`uri`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`notes` text,
	`color` text,
	`start_hour` integer NOT NULL,
	`start_minute` integer NOT NULL,
	`duration_min` integer NOT NULL,
	`repeat_kind` text DEFAULT 'WEEKLY' NOT NULL,
	`days_mask` integer DEFAULT 0 NOT NULL,
	`interval_weeks` integer DEFAULT 2 NOT NULL,
	`anchor_date` text,
	`ordinal_mask` integer DEFAULT 0 NOT NULL,
	`month_days_mask` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "events_duration_positive" CHECK("events"."duration_min" > 0)
);
--> statement-breakpoint
CREATE TABLE `folders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ring_state` (
	`alarm_id` integer NOT NULL,
	`ring_id` integer NOT NULL,
	`snoozes_used` integer DEFAULT 0 NOT NULL,
	`snoozed_until` integer,
	PRIMARY KEY(`alarm_id`, `ring_id`),
	FOREIGN KEY (`alarm_id`) REFERENCES `alarms`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ring_id`) REFERENCES `alarm_rings`(`id`) ON UPDATE no action ON DELETE cascade
);
