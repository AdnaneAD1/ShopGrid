-- Migration 007 : Schema complet Gros & Détail
-- Le stock est TOUJOURS enregistré en unités individuelles de référence (pièces, bouteilles, sachets...)
alter table produits add column if not exists contenance numeric;
alter table produits add column if not exists prix_carton numeric;
alter table produits add column if not exists vendu_au_detail boolean default true;
