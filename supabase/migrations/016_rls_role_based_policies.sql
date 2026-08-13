-- ============================================================
-- BOUTIQUE SAAS — Migration 016 : Sécurité RLS Avancée & Annulation Atomique
-- ============================================================

-- 1. SÉPARATION DES POLITIQUES RLS SUR LA TABLE VENTES PAR RÔLE
ALTER TABLE ventes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "isolation_boutique_ventes" ON ventes;
DROP POLICY IF EXISTS "ventes_select_policy" ON ventes;
DROP POLICY IF EXISTS "ventes_insert_policy" ON ventes;
DROP POLICY IF EXISTS "ventes_update_policy" ON ventes;
DROP POLICY IF EXISTS "ventes_delete_policy" ON ventes;

-- Lecture : tous les utilisateurs de la boutique
CREATE POLICY "ventes_select_policy" ON ventes
  FOR SELECT USING (
    boutique_id IN (SELECT boutique_id FROM profils WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM profils WHERE id = auth.uid() AND role = 'admin')
  );

-- Insertion : tous les vendeurs / employés / gérants / propriétaires de la boutique
CREATE POLICY "ventes_insert_policy" ON ventes
  FOR INSERT WITH CHECK (
    boutique_id IN (SELECT boutique_id FROM profils WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM profils WHERE id = auth.uid() AND role = 'admin')
  );

-- Modification (ex: règlement crédit, annulation) : gérant, propriétaire, admin uniquement
CREATE POLICY "ventes_update_policy" ON ventes
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM profils 
      WHERE id = auth.uid() 
      AND (
        (role IN ('proprietaire', 'gerant') AND boutique_id = ventes.boutique_id)
        OR role = 'admin'
      )
    )
  );

-- Suppression : propriétaire et admin uniquement
CREATE POLICY "ventes_delete_policy" ON ventes
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM profils 
      WHERE id = auth.uid() 
      AND (
        (role = 'proprietaire' AND boutique_id = ventes.boutique_id)
        OR role = 'admin'
      )
    )
  );

-- 2. SÉPARATION DES POLITIQUES RLS SUR LA TABLE PRODUITS
ALTER TABLE produits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "isolation_boutique_produits" ON produits;
DROP POLICY IF EXISTS "produits_select_policy" ON produits;
DROP POLICY IF EXISTS "produits_insert_policy" ON produits;
DROP POLICY IF EXISTS "produits_update_policy" ON produits;
DROP POLICY IF EXISTS "produits_delete_policy" ON produits;

CREATE POLICY "produits_select_policy" ON produits
  FOR SELECT USING (
    boutique_id IN (SELECT boutique_id FROM profils WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM profils WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "produits_insert_policy" ON produits
  FOR INSERT WITH CHECK (
    boutique_id IN (SELECT boutique_id FROM profils WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM profils WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "produits_update_policy" ON produits
  FOR UPDATE USING (
    boutique_id IN (SELECT boutique_id FROM profils WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM profils WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "produits_delete_policy" ON produits
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM profils 
      WHERE id = auth.uid() 
      AND (
        (role IN ('proprietaire', 'gerant') AND boutique_id = produits.boutique_id)
        OR role = 'admin'
      )
    )
  );

-- 3. UNICITÉ PAR BOUTIQUE POUR CODE_INTERNE
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_code_interne_boutique') THEN
    ALTER TABLE produits ADD CONSTRAINT uq_code_interne_boutique UNIQUE (boutique_id, code_interne);
  END IF;
END $$;

-- 4. FONCTION RPC : ANNULER UNE VENTE ET RESTITUER LE STOCK ATOMIQUEMENT
CREATE OR REPLACE FUNCTION annuler_vente_et_restituer_stock(
  p_vente_id uuid,
  p_annule_par uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vente ventes%rowtype;
  v_ligne record;
BEGIN
  -- 1. Récupérer et vérifier la vente
  SELECT * INTO v_vente FROM ventes WHERE id = p_vente_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vente non trouvée.';
  END IF;

  IF v_vente.annulee THEN
    RAISE EXCEPTION 'Cette vente a déjà été annulée.';
  END IF;

  -- 2. Marquer la vente comme annulée
  UPDATE ventes
  SET 
    annulee = true,
    annulee_par = p_annule_par,
    annulee_le = NOW()
  WHERE id = p_vente_id;

  -- 3. Restituer le stock pour chaque ligne de vente et insérer mouvement de stock
  FOR v_ligne IN SELECT * FROM lignes_vente WHERE vente_id = p_vente_id
  LOOP
    UPDATE produits
    SET stock = stock + v_ligne.quantite
    WHERE id = v_ligne.produit_id;

    INSERT INTO mouvements_stock (
      boutique_id,
      produit_id,
      type,
      quantite,
      motif,
      effectue_par
    ) VALUES (
      v_vente.boutique_id,
      v_ligne.produit_id,
      'ajustement_inventaire',
      v_ligne.quantite,
      'Annulation Vente #' || RIGHT(p_vente_id::text, 6),
      p_annule_par
    );
  END LOOP;

  -- 4. Annuler les reliquats / dettes rattachés à cette vente
  UPDATE reliquats_clients
  SET 
    statut = 'regle',
    montant_restant = 0,
    updated_at = NOW()
  WHERE vente_id = p_vente_id;

  RETURN to_jsonb(v_vente);
END;
$$;
