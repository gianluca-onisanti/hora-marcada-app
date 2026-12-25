-- Ajustada à mão: o drizzle-kit gerou o ADD COLUMN sem o ON DELETE SET NULL do schema.
-- Apagar a pasta deixa o evento sem pasta, como já acontece com os despertadores.
ALTER TABLE `events` ADD `folder_id` integer REFERENCES `folders`(`id`) ON DELETE set null;
