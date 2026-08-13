-- Migration 008 : Ajout des colonnes de remises (réductions) sur ventes et lignes_vente
alter table ventes add column if not exists remise numeric default 0;
alter table lignes_vente add column if not exists remise numeric default 0;
