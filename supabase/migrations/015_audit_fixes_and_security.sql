-- ============================================================
-- BOUTIQUE SAAS — Migration 015 : Correctifs d'Audit & Sécurité
-- ============================================================

-- 1. CORRECTION DE LA POLITIQUE RLS POUR LES INVITATIONS
DROP POLICY IF EXISTS "user_voit_son_invitation" ON invitations;
CREATE POLICY "user_voit_son_invitation" ON invitations
  FOR SELECT USING (
    email = (SELECT email FROM auth.users WHERE id = auth.uid())
    OR EXISTS (SELECT 1 FROM boutiques WHERE id = boutique_id AND proprietaire_id = auth.uid())
    OR EXISTS (SELECT 1 FROM profils WHERE id = auth.uid() AND role = 'admin')
  );

-- 2. CONTRAINTES DE VALIDATION BASE DE DONNÉES (CHECK CONSTRAINTS)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_ventes_total_positif') THEN
    ALTER TABLE ventes ADD CONSTRAINT check_ventes_total_positif CHECK (total >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_lignes_vente_qty_positive') THEN
    ALTER TABLE lignes_vente ADD CONSTRAINT check_lignes_vente_qty_positive CHECK (quantite > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_lignes_vente_prix_positif') THEN
    ALTER TABLE lignes_vente ADD CONSTRAINT check_lignes_vente_prix_positif CHECK (prix_unitaire >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_depenses_montant_positif') THEN
    ALTER TABLE depenses ADD CONSTRAINT check_depenses_montant_positif CHECK (montant > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_produits_boutique_not_null') THEN
    ALTER TABLE produits ADD CONSTRAINT check_produits_boutique_not_null CHECK (boutique_id IS NOT NULL);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_ventes_boutique_not_null') THEN
    ALTER TABLE ventes ADD CONSTRAINT check_ventes_boutique_not_null CHECK (boutique_id IS NOT NULL);
  END IF;
END $$;

-- 3. FONCTION RPC : ENREGISTRER UNE VENTE DE FAÇON ATOMIQUE (ACID + DECREMENT ATOMIQUE DU STOCK)
CREATE OR REPLACE FUNCTION enregistrer_vente_atomique(
  p_vente jsonb,
  p_lignes jsonb,
  p_dette jsonb DEFAULT NULL,
  p_reliquat jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vente_id uuid;
  v_vente_row ventes%rowtype;
  v_ligne jsonb;
  v_produit_id uuid;
  v_quantite numeric;
  v_prix_unitaire numeric;
  v_prix_achat_unitaire numeric;
  v_remise numeric;
BEGIN
  -- 1. Insérer la vente
  INSERT INTO ventes (
    boutique_id, vendeur_id, total, mode_paiement, statut_credit,
    client_nom, client_telephone, montant_recu, monnaie_rendue, remise
  ) VALUES (
    (p_vente->>'boutique_id')::uuid,
    (p_vente->>'vendeur_id')::uuid,
    (p_vente->>'total')::numeric,
    COALESCE(p_vente->>'mode_paiement', 'especes'),
    COALESCE(p_vente->>'statut_credit', 'non_applicable'),
    p_vente->>'client_nom',
    p_vente->>'client_telephone',
    COALESCE((p_vente->>'montant_recu')::numeric, 0),
    COALESCE((p_vente->>'monnaie_rendue')::numeric, 0),
    COALESCE((p_vente->>'remise')::numeric, 0)
  )
  RETURNING * INTO v_vente_row;

  v_vente_id := v_vente_row.id;

  -- 2. Dette client le cas échéant
  IF p_dette IS NOT NULL AND (p_dette->>'client_nom') IS NOT NULL AND length(trim(p_dette->>'client_nom')) > 0 THEN
    INSERT INTO reliquats_clients (
      boutique_id, client_nom, client_telephone, type,
      montant_initial, montant_restant, statut, vente_id, enregistre_par
    ) VALUES (
      (p_dette->>'boutique_id')::uuid,
      trim(p_dette->>'client_nom'),
      p_dette->>'client_telephone',
      'dette_client',
      (p_dette->>'montant_initial')::numeric,
      (p_dette->>'montant_restant')::numeric,
      'en_attente',
      v_vente_id,
      (p_dette->>'enregistre_par')::uuid
    );
  END IF;

  -- 3. Reliquat monnaie le cas échéant
  IF p_reliquat IS NOT NULL AND (p_reliquat->>'client_nom') IS NOT NULL AND length(trim(p_reliquat->>'client_nom')) > 0 THEN
    INSERT INTO reliquats_clients (
      boutique_id, client_nom, client_telephone, type,
      montant_initial, montant_restant, statut, vente_id, enregistre_par
    ) VALUES (
      (p_reliquat->>'boutique_id')::uuid,
      trim(p_reliquat->>'client_nom'),
      p_reliquat->>'client_telephone',
      'monnaie_due',
      (p_reliquat->>'montant_initial')::numeric,
      (p_reliquat->>'montant_restant')::numeric,
      'en_attente',
      v_vente_id,
      (p_reliquat->>'enregistre_par')::uuid
    );
  END IF;

  -- 4. Insérer les lignes de vente et décrémenter atomiquement les stocks
  FOR v_ligne IN SELECT * FROM jsonb_array_elements(p_lignes)
  LOOP
    v_produit_id := (v_ligne->>'produit_id')::uuid;
    v_quantite := (v_ligne->>'quantite')::numeric;
    v_prix_unitaire := (v_ligne->>'prix_unitaire')::numeric;
    v_prix_achat_unitaire := COALESCE((v_ligne->>'prix_achat_unitaire')::numeric, 0);
    v_remise := COALESCE((v_ligne->>'remise')::numeric, 0);

    INSERT INTO lignes_vente (
      vente_id, produit_id, quantite, prix_unitaire, prix_achat_unitaire, remise
    ) VALUES (
      v_vente_id, v_produit_id, v_quantite, v_prix_unitaire, v_prix_achat_unitaire, v_remise
    );

    -- Update stock de façon relative et atomique
    UPDATE produits
    SET stock = GREATEST(0, stock - v_quantite)
    WHERE id = v_produit_id;

    -- Mouvement de stock
    INSERT INTO mouvements_stock (
      boutique_id, produit_id, type, quantite, motif, effectue_par
    ) VALUES (
      v_vente_row.boutique_id,
      v_produit_id,
      'vente',
      -v_quantite,
      'Vente #' || RIGHT(v_vente_id::text, 6),
      v_vente_row.vendeur_id
    );
  END LOOP;

  RETURN to_jsonb(v_vente_row);
END;
$$;
