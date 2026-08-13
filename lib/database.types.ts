// Types générés manuellement correspondant au schéma SQL

export type Role = 'admin' | 'proprietaire' | 'gerant' | 'employe';
export type StatutBoutique = 'active' | 'suspendue';
export type TypeMouvement = 'entree' | 'ajustement_inventaire' | 'vente';
export type Unite = 'piece' | 'sac' | 'm' | 'yd' | 'kg' | 'g' | 'litre' | 'cl' | 'pack' | 'carton' | 'sachet' | 'bouteille' | 'boite';

export interface Boutique {
  id: string;
  nom: string;
  devise: string;
  statut: StatutBoutique;
  proprietaire_id?: string | null;
  created_at: string;
}

export interface Profil {
  id: string;
  boutique_id: string | null;
  role: Role;
  nom: string | null;
  max_boutiques: number;
  created_at: string;
}

export interface Invitation {
  id: string;
  email: string;
  boutique_id: string | null;
  role: Role;
  max_boutiques: number;
  utilisee: boolean;
  cree_par: string | null;
  created_at: string;
}

export interface Produit {
  id: string;
  boutique_id: string;
  nom: string;
  code_barre: string | null;
  code_interne: string | null;
  prix: number; // Prix unitaire de base (bouteille / pièce)
  prix_achat?: number | null;
  prix_carton?: number | null; // Prix de gros du carton/pack complet
  prix_achat_carton?: number | null; // Prix d'achat du carton chez le grossiste
  categorie: string | null;
  unite: Unite; // Unité de référence du stock (bouteille, piece, kg...)
  contenance?: number | null; // Nombre d'unités dans 1 carton/pack (ex: 24)
  format_unite?: string | null; // Format / volume unitaire standard (ex: 1.5L, 50cl, 1kg)
  vendu_au_detail?: boolean; // Vente à la bouteille/unité autorisée
  stock: number; // Toujours exprimé en unités individuelles
  seuil_alerte: number;
  actif?: boolean;
  quantite_minima?: number | null; // Taille de la portion / minima de vente (ex: 50 pour 50g)
  created_at: string;
}

export interface Vente {
  id: string;
  boutique_id: string;
  vendeur_id: string | null;
  total: number;
  mode_paiement: string; // 'especes' | 'momo' | 'credit'
  statut_credit?: 'non_applicable' | 'en_attente' | 'partiel' | 'paye';
  client_nom?: string | null;
  client_telephone?: string | null;
  mode_remboursement?: string | null;
  date_remboursement?: string | null;
  montant_recu?: number | null;
  monnaie_rendue?: number | null;
  remise?: number | null; // Remise globale sur le ticket
  annulee: boolean;
  annulee_par: string | null;
  annulee_le: string | null;
  created_at: string;
}

export interface LigneVente {
  id: string;
  vente_id: string;
  produit_id: string;
  quantite: number;
  prix_unitaire: number;
  prix_achat_unitaire?: number;
  remise?: number | null; // Remise spécifique sur cette ligne
}

export interface MouvementStock {
  id: string;
  boutique_id: string;
  produit_id: string;
  type: TypeMouvement;
  quantite: number;
  motif: string | null;
  effectue_par: string | null;
  prix_achat_unitaire?: number;
  created_at: string;
}

// Types enrichis pour l'affichage
export interface LigneVenteAvecProduit extends LigneVente {
  produit: Pick<Produit, 'nom' | 'unite' | 'categorie'>;
}

export interface VenteAvecLignes extends Vente {
  lignes_vente: LigneVenteAvecProduit[];
}

export interface ProduitAvecStatut extends Produit {
  statut_stock: 'ok' | 'faible' | 'rupture';
}

export interface Depense {
  id: string;
  boutique_id: string;
  montant: number;
  categorie: string; // 'Réapprovisionnement', 'Transport', 'Facture / Loyer', 'Salaire', 'Autre'
  description?: string | null;
  mode_paiement: string; // 'especes', 'momo'
  preuve_url?: string | null;
  enregistre_par?: string | null;
  created_at: string;
}

export interface ReliquatClient {
  id: string;
  boutique_id: string;
  client_nom: string;
  client_telephone?: string | null;
  type: 'monnaie_due' | 'dette_client';
  montant_initial: number;
  montant_restant: number;
  statut: 'en_attente' | 'partiel' | 'regle';
  vente_id?: string | null;
  enregistre_par?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaiementReliquat {
  id: string;
  reliquat_id: string;
  montant: number;
  mode_paiement: string;
  note?: string | null;
  effectue_par?: string | null;
  created_at: string;
}

// Type base de données pour le client Supabase
export interface Database {
  public: {
    Tables: {
      boutiques: { Row: Boutique; Insert: Omit<Boutique, 'id' | 'created_at'>; Update: Partial<Omit<Boutique, 'id'>> };
      profils: { Row: Profil; Insert: Omit<Profil, 'created_at'>; Update: Partial<Omit<Profil, 'id'>> };
      invitations: { Row: Invitation; Insert: Omit<Invitation, 'id' | 'created_at'>; Update: Partial<Omit<Invitation, 'id'>> };
      produits: { Row: Produit; Insert: Omit<Produit, 'id' | 'created_at'>; Update: Partial<Omit<Produit, 'id'>> };
      ventes: { Row: Vente; Insert: Omit<Vente, 'id' | 'created_at'>; Update: Partial<Omit<Vente, 'id'>> };
      lignes_vente: { Row: LigneVente; Insert: Omit<LigneVente, 'id'>; Update: Partial<LigneVente> };
      mouvements_stock: { Row: MouvementStock; Insert: Omit<MouvementStock, 'id' | 'created_at'>; Update: Partial<MouvementStock> };
      depenses: { Row: Depense; Insert: Omit<Depense, 'id' | 'created_at'>; Update: Partial<Depense> };
      reliquats_clients: { Row: ReliquatClient; Insert: Omit<ReliquatClient, 'id' | 'created_at' | 'updated_at'>; Update: Partial<ReliquatClient> };
      paiements_reliquats: { Row: PaiementReliquat; Insert: Omit<PaiementReliquat, 'id' | 'created_at'>; Update: Partial<PaiementReliquat> };
    };
  };
}
