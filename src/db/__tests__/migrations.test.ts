/// <reference types="node" />
/**
 * @jest-environment node
 *
 * Roda as migrações de verdade num SQLite em memória (o `node:sqlite`) e confere as
 * regras que o schema promete: elas valem também para o lado nativo, que escreve no
 * mesmo banco sem passar pelo código TS.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DRIZZLE_DIR = join(__dirname, '..', '..', '..', 'drizzle');

function freshDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const files = readdirSync(DRIZZLE_DIR).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    for (const statement of readFileSync(join(DRIZZLE_DIR, file), 'utf8').split('--> statement-breakpoint')) {
      db.exec(statement);
    }
  }
  return db;
}

function count(db: DatabaseSync, table: string) {
  return (db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as { c: number }).c;
}

describe('schema', () => {
  it('a new alarm is enabled, uses the system sound and has no agenda duration', () => {
    const db = freshDb();
    const row = db
      .prepare('INSERT INTO alarms (created_at) VALUES (0) RETURNING enabled, sound_is_system, agenda_duration_min')
      .get();
    expect(row).toEqual({ enabled: 1, sound_is_system: 1, agenda_duration_min: null });
  });

  it('an alarm has at most three rings', () => {
    const db = freshDb();
    db.exec('INSERT INTO alarms (created_at) VALUES (0)');
    db.exec('INSERT INTO alarm_rings (alarm_id, position, hour, minute) VALUES (1,0,6,0),(1,1,12,0),(1,2,18,0)');
    expect(() =>
      db.exec('INSERT INTO alarm_rings (alarm_id, position, hour, minute) VALUES (1,3,22,0)'),
    ).toThrow();
    expect(() =>
      db.exec('INSERT INTO alarm_rings (alarm_id, position, hour, minute) VALUES (1,0,7,0)'),
    ).toThrow();
  });

  it('a ring falls on the occurrence day or the day after, never later', () => {
    const db = freshDb();
    db.exec('INSERT INTO alarms (created_at) VALUES (0)');
    db.exec('INSERT INTO alarm_rings (alarm_id, position, hour, minute) VALUES (1,0,23,0)');
    expect(db.prepare('SELECT day_offset FROM alarm_rings').get()).toEqual({ day_offset: 0 });
    db.exec('INSERT INTO alarm_rings (alarm_id, position, hour, minute, day_offset) VALUES (1,1,1,0,1)');
    expect(() =>
      db.exec('INSERT INTO alarm_rings (alarm_id, position, hour, minute, day_offset) VALUES (1,2,1,0,2)'),
    ).toThrow();
  });

  it('upgrading a database that already has rings keeps them, with day_offset 0', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    const [first, ...rest] = readdirSync(DRIZZLE_DIR).filter((f) => f.endsWith('.sql')).sort();
    const apply = (file: string) => {
      for (const s of readFileSync(join(DRIZZLE_DIR, file), 'utf8').split('--> statement-breakpoint')) db.exec(s);
    };
    apply(first);
    db.exec('INSERT INTO alarms (created_at) VALUES (0)');
    db.exec('INSERT INTO alarm_rings (alarm_id, position, hour, minute) VALUES (1,0,7,0)');
    rest.forEach(apply);
    expect(db.prepare('SELECT hour, day_offset FROM alarm_rings').all()).toEqual([{ hour: 7, day_offset: 0 }]);
  });

  it('an event owns at most one alarm, and deleting the event deletes its alarm and rings', () => {
    const db = freshDb();
    db.exec(
      "INSERT INTO events (title, start_hour, start_minute, duration_min, created_at) VALUES ('Academia', 7, 0, 60, 0)",
    );
    db.exec('INSERT INTO alarms (event_id, created_at) VALUES (1, 0)');
    db.exec(
      "INSERT INTO alarm_rings (alarm_id, position, hour, minute, role) VALUES (1,0,7,0,'event_start'),(1,1,8,0,'event_end')",
    );
    expect(() => db.exec('INSERT INTO alarms (event_id, created_at) VALUES (1, 0)')).toThrow();

    db.exec('DELETE FROM events WHERE id = 1');
    expect(count(db, 'alarms')).toBe(0);
    expect(count(db, 'alarm_rings')).toBe(0);
  });

  it('an event needs a positive duration', () => {
    const db = freshDb();
    expect(() =>
      db.exec("INSERT INTO events (title, start_hour, start_minute, duration_min, created_at) VALUES ('x', 7, 0, 0, 0)"),
    ).toThrow();
  });

  it('deleting a folder keeps its alarms', () => {
    const db = freshDb();
    db.exec("INSERT INTO folders (name) VALUES ('Trabalho')");
    db.exec('INSERT INTO alarms (folder_id, created_at) VALUES (1, 0)');
    db.exec('DELETE FROM folders WHERE id = 1');
    expect(db.prepare('SELECT folder_id FROM alarms').get()).toEqual({ folder_id: null });
  });

  it('deleting a folder keeps its events, now without a folder', () => {
    const db = freshDb();
    db.exec("INSERT INTO folders (name) VALUES ('Trabalho')");
    db.exec(
      "INSERT INTO events (title, folder_id, start_hour, start_minute, duration_min, created_at) VALUES ('Daily', 1, 9, 55, 15, 0)",
    );
    db.exec('DELETE FROM folders WHERE id = 1');
    expect(db.prepare('SELECT title, folder_id FROM events').get()).toEqual({ title: 'Daily', folder_id: null });
  });

  it('an event cannot point to a folder that does not exist', () => {
    const db = freshDb();
    expect(() =>
      db.exec(
        "INSERT INTO events (title, folder_id, start_hour, start_minute, duration_min, created_at) VALUES ('x', 9, 9, 0, 15, 0)",
      ),
    ).toThrow(/FOREIGN KEY/);
  });

  it('deleting an original audio keeps the clip cut from it', () => {
    const db = freshDb();
    db.exec("INSERT INTO audio_clips (uri) VALUES ('content://a')");
    db.exec("INSERT INTO audio_clips (uri, original_uri, start_ms, end_ms) VALUES ('content://b', 'content://a', 0, 1000)");
    db.exec("DELETE FROM audio_clips WHERE uri = 'content://a'");
    expect(db.prepare('SELECT original_uri FROM audio_clips').get()).toEqual({ original_uri: null });
  });
});
