-- Test de l'inscription en libre-service (M10) : domaine, rôle par défaut, métadonnées.
-- Lancer avec : npm run db:test
-- Tout le test est annulé à la fin (exception finale) : rien n'est conservé en base.
do $$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  u3 uuid := gen_random_uuid();
  r text;
  n text;
  failed boolean;
  results text[] := '{}';
  errors int := 0;
begin
  -- 1. Une inscription @kwark.education crée un profil « collaborateur », nom repris des métadonnées.
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  values (u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'Test.Inscription@Kwark.Education', jsonb_build_object('full_name', '  Test Inscription  '));
  select role::text, full_name into r, n from public.profiles where id = u1;
  if r = 'collaborateur' then results := array_append(results, 'OK  inscription : rôle par défaut = collaborateur');
  else results := array_append(results, 'ERR rôle par défaut = ' || coalesce(r, 'aucun profil')); errors := errors + 1; end if;
  if n = 'Test Inscription' then results := array_append(results, 'OK  inscription : nom repris des métadonnées (espaces retirés)');
  else results := array_append(results, 'ERR nom = ' || coalesce(n, 'null')); errors := errors + 1; end if;
  if (select email from public.profiles where id = u1) = 'test.inscription@kwark.education' then
    results := array_append(results, 'OK  inscription : e-mail enregistré en minuscules');
  else results := array_append(results, 'ERR e-mail non normalisé'); errors := errors + 1; end if;

  -- 2. Un rôle glissé dans les métadonnées est ignoré (on ne peut pas s'auto-promouvoir).
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  values (u2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'test.promo@kwark.education', jsonb_build_object('full_name', 'Promo', 'role', 'super_admin'));
  select role::text into r from public.profiles where id = u2;
  if r = 'collaborateur' then results := array_append(results, 'OK  un rôle passé dans les métadonnées est ignoré');
  else results := array_append(results, 'ERR rôle obtenu par métadonnées : ' || coalesce(r, 'null')); errors := errors + 1; end if;

  -- 3. Les adresses hors domaine (dont les contournements classiques) sont refusées par la base.
  foreach n in array array['intrus@gmail.com', 'intrus@kwark.education.evil.com', 'intrus@sub.kwark.education', 'intrus@kwark-education.com', ''] loop
    failed := false;
    begin
      insert into auth.users (id, instance_id, aud, role, email)
      values (u3, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', nullif(n, ''));
    exception when others then failed := true; end;
    if failed then results := array_append(results, 'OK  adresse refusée par la base : ' || coalesce(nullif(n, ''), '(vide)'));
    else results := array_append(results, 'ERR adresse acceptée : ' || n); errors := errors + 1; end if;
  end loop;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end;
$$;
