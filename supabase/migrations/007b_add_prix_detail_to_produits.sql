-- Migration 007 : Ajout de la colonne prix_detail à la table produits (prix d'une seule unité d'un pack/carton)
alter table produits add column if not exists prix_detail numeric;
