-- ============================================================
-- BOUTIQUE SAAS — Migration 002 : Sécurité, Invitations & Multi-Boutiques
-- ============================================================
-- À exécuter dans Supabase SQL Editor APRÈS la migration 001
-- ============================================================

-- 1. ALTÉRATION DES TABLES
alter table profils add column if not exists max_boutiques integer not null default 1;
alter table boutiques add column if not exists proprietaire_id uuid references profils(id) on delete cascade;

-- 2. CORRECTION DE LA SÉCURITÉ ET DU TRIGGER
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profils (id, nom, role, boutique_id, max_boutiques)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nom', ''),
    case
      when new.raw_user_meta_data->>'role' in ('employe', 'gerant') then (new.raw_user_meta_data->>'role')
      else 'proprietaire'
    end,
    (new.raw_user_meta_data->>'boutique_id')::uuid,
    coalesce((new.raw_user_meta_data->>'max_boutiques')::integer, 1)
  );
  return new;
end;
$$;

-- RLS Profils
drop policy if exists "modifier_son_profil" on profils;
drop policy if exists "modifier_son_nom_et_active_boutique" on profils;

create policy "modifier_son_nom_et_active_boutique" on profils
  for update using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select role from profils where id = auth.uid())
    and max_boutiques = (select max_boutiques from profils where id = auth.uid())
    and (
      boutique_id is not distinct from (select boutique_id from profils where id = auth.uid())
      or exists (select 1 from boutiques where id = boutique_id and proprietaire_id = auth.uid())
      or exists (select 1 from profils where id = auth.uid() and role = 'admin')
    )
  );

drop policy if exists "insert_propre_profil" on profils;

-- 3. TABLE INVITATIONS
create table if not exists invitations (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  boutique_id   uuid references boutiques(id) on delete cascade,
  role          text not null default 'proprietaire',
  max_boutiques integer not null default 1,
  utilisee      boolean not null default false,
  cree_par      uuid references profils(id) on delete set null,
  created_at    timestamptz default now()
);

alter table invitations enable row level security;

drop policy if exists "admin_gere_invitations" on invitations;
create policy "admin_gere_invitations" on invitations
  for all using (
    exists (select 1 from profils where id = auth.uid() and role = 'admin')
    or exists (select 1 from boutiques where id = boutique_id and proprietaire_id = auth.uid())
  );

drop policy if exists "user_voit_son_invitation" on invitations;
create policy "user_voit_son_invitation" on invitations
  for select using (true);

-- 4. FONCTION DE VÉRIFICATION EMAIL
create or replace function verifier_email_connexion(p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_inv invitations%rowtype;
  v_user_exists boolean;
  v_total_users int;
begin
  -- Cas spécial : Premier démarrage de l'app (base de données vide)
  select count(*) into v_total_users from profils;
  if v_total_users = 0 then
    return jsonb_build_object(
      'statut', 'premiere_connexion',
      'role', 'proprietaire',
      'max_boutiques', 5,
      'is_premier_compte', true
    );
  end if;

  select exists(select 1 from auth.users where lower(email) = v_email) into v_user_exists;

  if v_user_exists then
    return jsonb_build_object('statut', 'login_normal');
  end if;

  select * into v_inv
  from invitations
  where lower(email) = v_email and utilisee = false
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'statut', 'premiere_connexion',
      'role', v_inv.role,
      'max_boutiques', v_inv.max_boutiques,
      'boutique_id', v_inv.boutique_id
    );
  else
    return jsonb_build_object(
      'statut', 'non_autorise',
      'message', 'Aucune invitation trouvée pour cet email. Veuillez contacter votre administrateur.'
    );
  end if;
end;
$$;

-- 5. FONCTIONS DE GESTION

-- Admin invite un propriétaire par EMAIL
create or replace function admin_inviter_proprietaire(
  p_email text,
  p_max_boutiques integer default 1
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_admin_id uuid := auth.uid();
  v_inv_id uuid;
  v_email text := lower(trim(p_email));
begin
  if not exists (select 1 from profils where id = v_admin_id and role = 'admin') then
    raise exception 'Accès refusé : rôle admin requis';
  end if;

  insert into invitations (email, role, max_boutiques, cree_par)
  values (v_email, 'proprietaire', coalesce(p_max_boutiques, 1), v_admin_id)
  returning id into v_inv_id;

  return jsonb_build_object('invitation_id', v_inv_id, 'email', v_email, 'max_boutiques', p_max_boutiques);
end;
$$;

-- Admin modifie quota
create or replace function admin_update_max_boutiques(
  p_profil_id uuid,
  p_max_boutiques integer
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profils where id = auth.uid() and role = 'admin') then
    raise exception 'Accès refusé : rôle admin requis';
  end if;

  update profils set max_boutiques = p_max_boutiques where id = p_profil_id;
end;
$$;

-- Propriétaire invite un Gérant ou Employé pour une boutique spécifique
create or replace function proprietaire_inviter_membre(
  p_boutique_id uuid,
  p_email text,
  p_role text default 'employe' -- 'gerant' ou 'employe'
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_inv_id uuid;
  v_email text := lower(trim(p_email));
begin
  if p_role not in ('gerant', 'employe') then
    raise exception 'Le rôle doit être gérant ou employé';
  end if;

  if not exists (select 1 from boutiques where id = p_boutique_id and proprietaire_id = v_user_id)
     and not exists (select 1 from profils where id = v_user_id and role = 'admin') then
    raise exception 'Accès refusé : vous n''êtes pas le propriétaire de cette boutique';
  end if;

  insert into invitations (email, boutique_id, role, max_boutiques, cree_par)
  values (v_email, p_boutique_id, p_role, 0, v_user_id)
  returning id into v_inv_id;

  return jsonb_build_object('invitation_id', v_inv_id, 'email', v_email, 'boutique_id', p_boutique_id, 'role', p_role);
end;
$$;

-- Validation de l'invitation au premier login
create or replace function valider_invitation(p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_inv invitations%rowtype;
begin
  select * into v_inv
  from invitations
  where lower(email) = lower(trim(p_email)) and utilisee = false
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('valide', false);
  end if;

  update profils
  set boutique_id = coalesce(v_inv.boutique_id, profils.boutique_id),
      role = v_inv.role,
      max_boutiques = v_inv.max_boutiques
  where id = auth.uid();

  update invitations set utilisee = true where id = v_inv.id;

  return jsonb_build_object(
    'valide', true,
    'role', v_inv.role,
    'max_boutiques', v_inv.max_boutiques,
    'boutique_id', v_inv.boutique_id
  );
end;
$$;

-- Création de boutique par le propriétaire
create or replace function proprietaire_creer_boutique(
  p_nom text,
  p_devise text default 'XOF'
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_max int;
  v_actuel int;
  v_new_boutique_id uuid;
begin
  select role, max_boutiques into v_role, v_max
  from profils where id = v_user_id;

  if v_role <> 'proprietaire' and v_role <> 'admin' then
    raise exception 'Seul un propriétaire ou admin peut créer une boutique';
  end if;

  select count(*) into v_actuel
  from boutiques where proprietaire_id = v_user_id;

  if v_role <> 'admin' and v_actuel >= v_max then
    raise exception 'Quota maximum de boutiques atteint (%/%)', v_actuel, v_max;
  end if;

  insert into boutiques (nom, devise, statut, proprietaire_id)
  values (p_nom, p_devise, 'active', v_user_id)
  returning id into v_new_boutique_id;

  update profils
  set boutique_id = v_new_boutique_id
  where id = v_user_id;

  return jsonb_build_object('boutique_id', v_new_boutique_id, 'nom', p_nom);
end;
$$;

-- 6. POLICIES D'ISOLATION DE DONNÉES STRICTES
drop policy if exists "produits_par_boutique" on produits;
create policy "produits_par_boutique" on produits
  for all using (
    boutique_id = (select boutique_id from profils where id = auth.uid()) or
    exists (select 1 from profils where id = auth.uid() and role = 'admin')
  );

drop policy if exists "ventes_par_boutique" on ventes;
create policy "ventes_par_boutique" on ventes
  for all using (
    boutique_id = (select boutique_id from profils where id = auth.uid()) or
    exists (select 1 from profils where id = auth.uid() and role = 'admin')
  );

drop policy if exists "lignes_vente_par_boutique" on lignes_vente;
create policy "lignes_vente_par_boutique" on lignes_vente
  for all using (
    exists (
      select 1 from ventes
      where id = lignes_vente.vente_id
      and (boutique_id = (select boutique_id from profils where id = auth.uid()) or exists (select 1 from profils where id = auth.uid() and role = 'admin'))
    )
  );

drop policy if exists "mouvements_stock_par_boutique" on mouvements_stock;
create policy "mouvements_stock_par_boutique" on mouvements_stock
  for all using (
    boutique_id = (select boutique_id from profils where id = auth.uid()) or
    exists (select 1 from profils where id = auth.uid() and role = 'admin')
  );
