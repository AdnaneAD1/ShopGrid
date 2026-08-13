-- Migration 014: Colonne quantite_minima pour la vente par portion / minima
ALTER TABLE IF EXISTS produits ADD COLUMN IF NOT EXISTS quantite_minima NUMERIC DEFAULT 1;

-- Mettre à jour les produits existants sans minima pour avoir quantite_minima = 1
UPDATE produits SET quantite_minima = 1 WHERE quantite_minima IS NULL OR quantite_minima <= 0;
