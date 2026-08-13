-- Migration 009: Dépenses / Sorties de Caisse, Reliquats Clients & Remboursements Partiels

-- Table depenses (Sorties de caisse)
CREATE TABLE IF NOT EXISTS depenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  boutique_id UUID NOT NULL REFERENCES boutiques(id) ON DELETE CASCADE,
  montant NUMERIC NOT NULL CHECK (montant > 0),
  categorie TEXT NOT NULL DEFAULT 'Autre',
  description TEXT,
  mode_paiement TEXT NOT NULL DEFAULT 'especes',
  enregistre_par UUID REFERENCES profils(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table reliquats_clients (Monnaies dues au client & Dettes clients)
CREATE TABLE IF NOT EXISTS reliquats_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  boutique_id UUID NOT NULL REFERENCES boutiques(id) ON DELETE CASCADE,
  client_nom TEXT NOT NULL,
  client_telephone TEXT,
  type TEXT NOT NULL CHECK (type IN ('monnaie_due', 'dette_client')),
  montant_initial NUMERIC NOT NULL CHECK (montant_initial > 0),
  montant_restant NUMERIC NOT NULL CHECK (montant_restant >= 0),
  statut TEXT NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'partiel', 'regle')),
  vente_id UUID REFERENCES ventes(id) ON DELETE SET NULL,
  enregistre_par UUID REFERENCES profils(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table paiements_reliquats (Versements & Remboursements partiels)
CREATE TABLE IF NOT EXISTS paiements_reliquats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reliquat_id UUID NOT NULL REFERENCES reliquats_clients(id) ON DELETE CASCADE,
  montant NUMERIC NOT NULL CHECK (montant > 0),
  mode_paiement TEXT NOT NULL DEFAULT 'especes',
  note TEXT,
  effectue_par UUID REFERENCES profils(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes pour performance
CREATE INDEX IF NOT EXISTS idx_depenses_boutique ON depenses(boutique_id);
CREATE INDEX IF NOT EXISTS idx_reliquats_boutique ON reliquats_clients(boutique_id);
CREATE INDEX IF NOT EXISTS idx_reliquats_statut ON reliquats_clients(statut);
CREATE INDEX IF NOT EXISTS idx_paiements_reliquats_rel ON paiements_reliquats(reliquat_id);

-- RLS Policies
ALTER TABLE depenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE reliquats_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE paiements_reliquats ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Utilisateurs voient les dépenses de leur boutique"
  ON depenses FOR ALL
  USING (
    boutique_id IN (
      SELECT boutique_id FROM profils WHERE profils.id = auth.uid()
    )
  );

CREATE POLICY "Utilisateurs voient les reliquats de leur boutique"
  ON reliquats_clients FOR ALL
  USING (
    boutique_id IN (
      SELECT boutique_id FROM profils WHERE profils.id = auth.uid()
    )
  );

CREATE POLICY "Utilisateurs voient les paiements de reliquats de leur boutique"
  ON paiements_reliquats FOR ALL
  USING (
    reliquat_id IN (
      SELECT id FROM reliquats_clients WHERE boutique_id IN (
        SELECT boutique_id FROM profils WHERE profils.id = auth.uid()
      )
    )
  );
