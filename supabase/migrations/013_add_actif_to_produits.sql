-- Migration 013: Colonne actif pour archivage / soft-delete des produits
ALTER TABLE IF EXISTS produits ADD COLUMN IF NOT EXISTS actif BOOLEAN DEFAULT true;

-- Mettre à jour les produits existants pour s'assurer qu'ils ont actif = true
UPDATE produits SET actif = true WHERE actif IS NULL;
