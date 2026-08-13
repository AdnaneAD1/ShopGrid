-- ============================================================
-- BOUTIQUE SAAS — Migration 004 : Historisation des Prix & Marge Immuable
-- ============================================================

-- 1. Ajouter la colonne prix_achat sur la table produits
alter table produits add column if not exists prix_achat numeric null default 0;

-- 2. Ajouter la colonne prix_achat_unitaire sur mouvements_stock pour l'historique des arrivages
alter table mouvements_stock add column if not exists prix_achat_unitaire numeric null default 0;

-- 3. Ajouter la colonne prix_achat_unitaire sur lignes_vente pour verrouiller l'historique des ventes sans être altéré par les changements futurs
alter table lignes_vente add column if not exists prix_achat_unitaire numeric null default 0;

-- 4. Commentaires
comment on column produits.prix_achat is 'Prix d''achat unitaire actuel auprès du fournisseur';
comment on column mouvements_stock.prix_achat_unitaire is 'Prix d''achat unitaire au moment de cet arrivage précis';
comment on column lignes_vente.prix_achat_unitaire is 'Prix d''achat unitaire au moment où la vente a été effectuée';
