-- Migration 005 : Ajout des colonnes montant_recu et monnaie_rendue aux ventes
alter table ventes add column if not exists montant_recu numeric;
alter table ventes add column if not exists monnaie_rendue numeric;
