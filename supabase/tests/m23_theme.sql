-- Test V2 lot 5 : le thème appartient à la personne.
-- Lancer avec : npm run db:test   (tout est annulé à la fin : rien n'est conservé en base)
do $$
declare
  sa uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); co uuid := gen_random_uuid();
  n int; msg text; r record; results text[] := '{}'; errors int := 0;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values (sa, 'zz.m23.sa@kwark.education', 'ZZ SA'), (m1, 'zz.m23.m1@kwark.education', 'ZZ Membre'), (co, 'zz.m23.co@kwark.education', 'ZZ Collab')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id = m1;
  if (select count(*) from public.profiles where id in (sa, m1, co) and theme = 'clair') = 3 then results := array_append(results, 'OK  « clair » par défaut pour tous les rôles');
  else results := array_append(results, 'ERR valeur par défaut'); errors := errors + 1; end if;
  for r in select * from (values
      (1, m1, 'un membre choisit le thème sombre', format('update public.profiles set theme = ''sombre'' where id = %L', m1), '1'),
      (2, co, 'un collaborateur choisit « système »', format('update public.profiles set theme = ''systeme'' where id = %L', co), '1'),
      (3, m1, 'une valeur inconnue est refusée', format('update public.profiles set theme = ''rose'' where id = %L', m1), 'refus'),
      (4, co, 'un collaborateur ne change pas celui d’un autre', format('update public.profiles set theme = ''clair'' where id = %L', m1), '0'),
      (5, sa, 'une super admin non plus', format('update public.profiles set theme = ''clair'' where id = %L', m1), 'refus')) as t(i, who, label, q, want) order by i loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.who, 'role', 'authenticated')::text, true);
    begin set local role authenticated; execute r.q; get diagnostics n = row_count; msg := n::text; exception when others then msg := 'refus'; end;
    reset role;
    if msg = r.want then results := array_append(results, 'OK  ' || r.label); else results := array_append(results, 'ERR ' || r.label || ' : ' || msg); errors := errors + 1; end if;
  end loop;
  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end $$;
