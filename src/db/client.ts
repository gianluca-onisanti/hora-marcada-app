import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import * as schema from './schema';

/**
 * Nome do arquivo do banco. O módulo nativo abre este mesmo arquivo para agendar os
 * toques com o app fechado: não renomeie sem mudar lá também.
 */
export const DATABASE_NAME = 'horamarcada.db';

export const sqlite = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });

// WAL deixa o lado nativo ler enquanto o JS escreve, e vice-versa.
sqlite.execSync('PRAGMA journal_mode = WAL;');
sqlite.execSync('PRAGMA foreign_keys = ON;');

export const db = drizzle(sqlite, { schema });
