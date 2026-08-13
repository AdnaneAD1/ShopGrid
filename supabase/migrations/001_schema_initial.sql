-- ============================================================
-- BOUTIQUE SAAS — Migration initiale
-- Version : 001
-- ============================================================

-- ─────────────────────────────────────────
-- BOUTIQUES
-- ─────────────────────────────────────────
create table if not exists boutiques (
  id         uuid primary key default gen_random_uuid(),
  nom        text not null,
  devise     text not null default 'XOF',
  statut     text not null default 'active', -- 'active' | 'suspendue'
  created_at timestamptz default now()
);

-- ─────────────────────────────────────────
-- PROFILS (rattachement user → boutique + rôle)
-- ─────────────────────────────────────────
create table if not exists profils (
  id          uuid primary key references auth.users(id) on delete cascade,
  boutique_id uuid references boutiques(id) on delete set null,
  role        text not null default 'proprietaire', -- 'admin'|'proprietaire'|'employe'
  nom         text,
  created_at  timestamptz default now()
);

-- ─────────────────────────────────────────
-- PRODUITS
-- ─────────────────────────────────────────
create table if not exists produits (
  id            uuid primary key default gen_random_uuid(),
  boutique_id   uuid references boutiques(id) on delete cascade not null,
  nom           text not null,
  code_barre    text,
  code_interne  text,
  prix          numeric not null,
  categorie     text,
  unite         text not null default 'piece', -- 'piece'|'kg'|'g'|'litre'|'cl'
  stock         numeric not null default 0,
  seuil_alerte  numeric not null default 5,
  created_at    timestamptz default now()
);

create index if not exists idx_produits_boutique    on produits(boutique_id);
create index if not exists idx_produits_code_barre  on produits(code_barre) where code_barre is not null;
create index if not exists idx_produits_code_interne on produits(code_interne) where code_interne is not null;

-- ─────────────────────────────────────────
-- VENTES (ticket)
-- ─────────────────────────────────────────
create table if not exists ventes (
  id              uuid primary key default gen_random_uuid(),
  boutique_id     uuid references boutiques(id) on delete cascade not null,
  vendeur_id      uuid references profils(id) on delete set null,
  total           numeric not null,
  mode_paiement   text not null default 'especes',
  annulee         boolean not null default false,
  annulee_par     uuid references profils(id) on delete set null,
  annulee_le      timestamptz,
  created_at      timestamptz default now()
);

create index if not exists idx_ventes_boutique_date on ventes(boutique_id, created_at desc);

-- ─────────────────────────────────────────
-- LIGNES DE VENTE
-- ─────────────────────────────────────────
create table if not exists lignes_vente (
  id             uuid primary key default gen_random_uuid(),
  vente_id       uuid references ventes(id) on delete cascade not null,
  produit_id     uuid references produits(id) on delete restrict not null,
  quantite       numeric not null,
  prix_unitaire  numeric not null
);

create index if not exists idx_lignes_vente_vente on lignes_vente(vente_id);

-- ─────────────────────────────────────────
-- MOUVEMENTS DE STOCK
-- ─────────────────────────────────────────
create table if not exists mouvements_stock (
  id            uuid primary key default gen_random_uuid(),
  boutique_id   uuid references boutiques(id) on delete cascade not null,
  produit_id    uuid references produits(id) on delete restrict not null,
  type          text not null, -- 'entree'|'ajustement_inventaire'|'vente'
  quantite      numeric not null, -- positif ou négatif
  motif         text,
  effectue_par  uuid references profils(id) on delete set null,
  created_at    timestamptz default now()
);

create index if not exists idx_mouvements_boutique on mouvements_stock(boutique_id, created_at desc);

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

alter table boutiques       enable row level security;
alter table profils         enable row level security;
alter table produits        enable row level security;
alter table ventes          enable row level security;
alter table lignes_vente    enable row level security;
alter table mouvements_stock enable row level security;

-- ─────────────────────────────────────────
-- BOUTIQUES : admin seulement
-- ─────────────────────────────────────────
create policy "admin_gere_boutiques" on boutiques
  for all using (
    exists (select 1 from profils where id = auth.uid() and role = 'admin')
  );

-- Lecture boutique propre pour les non-admins (pour afficher le nom en UI)
create policy "user_voit_sa_boutique" on boutiques
  for select using (
    id in (select boutique_id from profils where id = auth.uid())
  );

-- ─────────────────────────────────────────
-- PROFILS
-- ─────────────────────────────────────────
create policy "voir_son_profil" on profils
  for select using (id = auth.uid());

create policy "modifier_son_profil" on profils
  for update using (id = auth.uid());

-- Propriétaire voit les profils de sa boutique (pour gestion employés)
create policy "proprietaire_voit_employes" on profils
  for select using (
    boutique_id in (select boutique_id from profils where id = auth.uid())
    and exists (select 1 from profils where id = auth.uid() and role in ('proprietaire','admin'))
  );

-- Insertion du propre profil à la création (géré par trigger, voir ci-dessous)
create policy "insert_propre_profil" on profils
  for insert with check (id = auth.uid());

-- ─────────────────────────────────────────
-- PRODUITS — isolation par boutique
-- ─────────────────────────────────────────
create policy "isolation_boutique_produits" on produits
  for all using (
    boutique_id in (select boutique_id from profils where id = auth.uid())
  );

-- ─────────────────────────────────────────
-- VENTES — isolation par boutique
-- ─────────────────────────────────────────
create policy "isolation_boutique_ventes" on ventes
  for all using (
    boutique_id in (select boutique_id from profils where id = auth.uid())
  );

-- ─────────────────────────────────────────
-- LIGNES DE VENTE — isolation via vente parente
-- ─────────────────────────────────────────
create policy "isolation_via_vente" on lignes_vente
  for all using (
    vente_id in (
      select id from ventes where boutique_id in (
        select boutique_id from profils where id = auth.uid()
      )
    )
  );

-- ─────────────────────────────────────────
-- MOUVEMENTS DE STOCK — isolation par boutique
-- ─────────────────────────────────────────
create policy "isolation_boutique_mouvements" on mouvements_stock
  for all using (
    boutique_id in (select boutique_id from profils where id = auth.uid())
  );

-- ============================================================
-- TRIGGER : création automatique du profil à l'inscription
-- ============================================================

create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profils (id, nom, role, boutique_id)
  values (
    new.id,
    new.raw_user_meta_data->>'nom',
    coalesce(new.raw_user_meta_data->>'role', 'proprietaire'),
    (new.raw_user_meta_data->>'boutique_id')::uuid
  );
  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();

-- ============================================================
-- FONCTION : générer un code interne unique par boutique
-- ============================================================

create or replace function generate_code_interne(p_boutique_id uuid)
returns text language plpgsql as $$
declare
  v_count integer;
  v_code  text;
begin
  select count(*) into v_count
  from produits
  where boutique_id = p_boutique_id and code_interne is not null;
  
  v_code := 'INT-' || lpad((v_count + 1)::text, 4, '0');
  return v_code;
end;
$$;
