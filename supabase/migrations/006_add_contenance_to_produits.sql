-- Migration 006 : Ajout de la colonne contenance à la table produits (ex: 24 bouteilles par carton)
alter table produits add column if not exists contenance numeric;
