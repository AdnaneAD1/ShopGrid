-- Migration 012: Activer Supabase Realtime sur toutes les tables de l'application SaaS
-- Exécuter dans le SQL Editor Supabase si le temps réel est inactif

-- 1. Configuration de REPLICA IDENTITY FULL pour diffuser les deltas complets
ALTER TABLE IF EXISTS produits REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS ventes REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS lignes_vente REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS depenses REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS reliquats_clients REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS paiements_reliquats REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS mouvements_stock REPLICA IDENTITY FULL;

-- 2. Publication Supabase Realtime
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE produits, ventes, lignes_vente, depenses, reliquats_clients, paiements_reliquats, mouvements_stock;
