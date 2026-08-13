-- Migration 018: Fonctions de changement de rôle d'employé et de suspension de propriétaire

-- 1. Propriétaire / Admin modifie le rôle d'un membre de sa boutique (Gérant <=> Employé)
create or replace function proprietaire_changer_role_membre(
  p_profil_id uuid,
  p_role text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid;
  v_user_role text;
  v_user_boutique_id uuid;
  v_target_boutique_id uuid;
  v_target_role text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Non authentifié';
  end if;

  if p_role not in ('gerant', 'employe') then
    raise exception 'Rôle invalide : uniquement gerant ou employe';
  end if;

  select role, boutique_id into v_user_role, v_user_boutique_id
  from profils where id = v_user_id;

  select boutique_id, role into v_target_boutique_id, v_target_role
  from profils where id = p_profil_id;

  if v_target_boutique_id is null then
    raise exception 'L''utilisateur n''appartient à aucune boutique';
  end if;

  -- Seul l'admin ou le propriétaire de la boutique peut changer les rôles
  if v_user_role <> 'admin' then
    if not exists (
      select 1 from boutiques
      where id = v_target_boutique_id and proprietaire_id = v_user_id
    ) then
      raise exception 'Accès refusé : vous n''êtes pas le propriétaire de cette boutique';
    end if;
  end if;

  if v_target_role in ('proprietaire', 'admin') then
    raise exception 'Impossible de modifier le rôle d''un propriétaire ou administrateur';
  end if;

  update profils
  set role = p_role::role
  where id = p_profil_id;

  return jsonb_build_object('succes', true, 'profil_id', p_profil_id, 'nouveau_role', p_role);
end;
$$;

-- 2. Admin suspend ou réactive toutes les boutiques d'un propriétaire
create or replace function admin_changer_statut_proprietaire(
  p_proprietaire_id uuid,
  p_statut text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid;
  v_user_role text;
  v_count integer;
begin
  v_user_id := auth.uid();
  select role into v_user_role from profils where id = v_user_id;

  if v_user_role <> 'admin' then
    raise exception 'Accès refusé : réservé aux administrateurs';
  end if;

  if p_statut not in ('active', 'suspendue') then
    raise exception 'Statut invalide';
  end if;

  update boutiques
  set statut = p_statut::statut_boutique
  where proprietaire_id = p_proprietaire_id;

  get diagnostics v_count = row_count;

  return jsonb_build_object('succes', true, 'proprietaire_id', p_proprietaire_id, 'boutiques_modifiees', v_count, 'nouveau_statut', p_statut);
end;
$$;
