-- Escrita à mão. O drizzle-kit gerou uma recriação da tabela que copiava day_offset
-- da tabela antiga (onde ele ainda não existe) e falharia em todo aparelho. Uma coluna
-- nova com default não precisa de recriação: o SQLite aceita ADD COLUMN com CHECK.
ALTER TABLE `alarm_rings` ADD `day_offset` integer DEFAULT 0 NOT NULL CHECK (`day_offset` BETWEEN 0 AND 1);
