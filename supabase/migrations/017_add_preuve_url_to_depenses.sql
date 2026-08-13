-- Migration 017: Ajouter la colonne preuve_url sur les dépenses
ALTER TABLE depenses ADD COLUMN IF NOT EXISTS preuve_url TEXT;
