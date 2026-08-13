-- Migration 011: Support des Ventes à Crédit & Règlement des Dettes

ALTER TABLE ventes
  ADD COLUMN IF NOT EXISTS statut_credit TEXT DEFAULT 'non_applicable' CHECK (statut_credit IN ('non_applicable', 'en_attente', 'paye')),
  ADD COLUMN IF NOT EXISTS client_nom TEXT,
  ADD COLUMN IF NOT EXISTS client_telephone TEXT,
  ADD COLUMN IF NOT EXISTS mode_remboursement TEXT,
  ADD COLUMN IF NOT EXISTS date_remboursement TIMESTAMPTZ;

-- RPC pour régler une dette de vente à crédit en 1 clic
CREATE OR REPLACE FUNCTION regler_dette_credit(
  p_vente_id UUID,
  p_mode_remboursement TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_vente RECORD;
  v_rel_id UUID;
BEGIN
  -- 1. Récupérer la vente
  SELECT * INTO v_vente FROM ventes WHERE id = p_vente_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vente introuvable';
  END IF;

  -- 2. Mettre à jour la vente
  UPDATE ventes
  SET 
    statut_credit = 'paye',
    mode_remboursement = p_mode_remboursement,
    date_remboursement = NOW()
  WHERE id = p_vente_id;

  -- 3. Mettre à jour le reliquat / dette client rattaché
  UPDATE reliquats_clients
  SET 
    statut = 'regle',
    montant_restant = 0,
    updated_at = NOW()
  WHERE vente_id = p_vente_id
  RETURNING id INTO v_rel_id;

  -- 4. Ajouter l'historique du versement
  IF v_rel_id IS NOT NULL THEN
    INSERT INTO paiements_reliquats (reliquat_id, montant, mode_paiement, note, effectue_par)
    VALUES (v_rel_id, v_vente.total, p_mode_remboursement, 'Règlement total dette à crédit', auth.uid());
  END IF;

  RETURN jsonb_build_object('success', true, 'vente_id', p_vente_id);
END;
$$;
