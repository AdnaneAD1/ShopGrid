-- ============================================================
-- BOUTIQUE SAAS — Migration 003 : Correction de la Récurrence RLS (Résolution Erreur 500)
-- ============================================================
-- À exécuter dans Supabase SQL Editor pour corriger la boucle d'évaluation RLS
-- ============================================================

-- 1. FONCTIONS HELPERS SECURITY DEFINER (Bypass RLS pour éviter les boucles infinies)
create or replace function get_auth_role()
returns text language sql security definer set search_path = public stable as $$
  select role from profils where id = auth.uid();
$$;

create or replace function get_auth_boutique_id()
returns uuid language sql security definer set search_path = public stable as $$
  select boutique_id from profils where id = auth.uid();
$$;

-- 2. POLITIQUES RLS SUR PROFILS
drop policy if exists "voir_son_profil" on profils;
drop policy if exists "proprietaire_voit_employes" on profils;
drop policy if exists "modifier_son_profil" on profils;
drop policy if exists "modifier_son_nom_et_active_boutique" on profils;
drop policy if exists "select_profils" on profils;
drop policy if exists "update_profils" on profils;

create policy "select_profils" on profils
  for select using (
    id = auth.uid()
    or get_auth_role() = 'admin'
    or (
      boutique_id is not null 
      and boutique_id = get_auth_boutique_id() 
      and get_auth_role() in ('proprietaire', 'gerant')
    )
  );

create policy "update_profils" on profils
  for update using (
    id = auth.uid() or get_auth_role() = 'admin'
  );

-- 3. POLITIQUES RLS SUR PRODUITS
drop policy if exists "isolation_boutique_produits" on produits;
create policy "isolation_boutique_produits" on produits
  for all using (
    get_auth_role() = 'admin'
    or boutique_id = get_auth_boutique_id()
    or exists (select 1 from boutiques where id = produits.boutique_id and proprietaire_id = auth.uid())
  );

-- 4. POLITIQUES RLS SUR VENTES
drop policy if exists "isolation_boutique_ventes" on ventes;
create policy "isolation_boutique_ventes" on ventes
  for all using (
    get_auth_role() = 'admin'
    or boutique_id = get_auth_boutique_id()
    or exists (select 1 from boutiques where id = ventes.boutique_id and proprietaire_id = auth.uid())
  );

-- 5. POLITIQUES RLS SUR LIGNES_VENTE
drop policy if exists "isolation_via_vente" on lignes_vente;
create policy "isolation_via_vente" on lignes_vente
  for all using (
    get_auth_role() = 'admin'
    or exists (
      select 1 from ventes 
      where ventes.id = lignes_vente.vente_id 
      and (
        ventes.boutique_id = get_auth_boutique_id()
        or exists (select 1 from boutiques where id = ventes.boutique_id and proprietaire_id = auth.uid())
      )
    )
  );

-- 6. POLITIQUES RLS SUR MOUVEMENTS_STOCK
drop policy if exists "isolation_boutique_mouvements" on mouvements_stock;
create policy "isolation_boutique_mouvements" on mouvements_stock
  for all using (
    get_auth_role() = 'admin'
    or boutique_id = get_auth_boutique_id()
    or exists (select 1 from boutiques where id = mouvements_stock.boutique_id and proprietaire_id = auth.uid())
  );

-- 7. POLITIQUES RLS SUR BOUTIQUES
drop policy if exists "voir_sa_boutique" on boutiques;
drop policy if exists "proprietaire_gere_ses_boutiques" on boutiques;

create policy "voir_sa_boutique" on boutiques
  for select using (
    get_auth_role() = 'admin'
    or id = get_auth_boutique_id()
    or proprietaire_id = auth.uid()
  );

create policy "proprietaire_gere_ses_boutiques" on boutiques
  for all using (
    get_auth_role() = 'admin'
    or proprietaire_id = auth.uid()
  );
