-- Migration 010: Ajout du format / contenance unétaire (ex: 1.5L, 50cl, 1kg) aux produits
alter table produits add column if not exists format_unite text;
