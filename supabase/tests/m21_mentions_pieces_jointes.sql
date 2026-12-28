-- Test V2 lot 3 : mentions, pièces jointes, fichiers, notifications, rôle par rôle.
-- Lancer avec : npm run db:test   (tout est annulé à la fin : rien n'est conservé en base)
do $$
declare
  sa uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid();
  co uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid();
  ta uuid := gen_random_uuid(); demande uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  note uuid; pub uuid; f1 text; f2 text; f3 text; n int; k int; ok boolean; msg text; label text;
  results text[] := '{}'; errors int := 0;
  r record;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, jsonb_build_object('full_name', name)
  from (values
    (sa, 'zz.m21.sa@kwark.education', 'ZZ SA'), (m1, 'zz.m21.m1@kwark.education', 'ZZ Membre Un'), (m3, 'zz.m21.m3@kwark.education', 'ZZ Membre Trois'),
    (m2, 'zz.m21.m2@kwark.education', 'ZZ Membre B'), (co, 'zz.m21.co@kwark.education', 'ZZ Collab'), (c2, 'zz.m21.c2@kwark.education', 'ZZ Autre')) as t(id, email, name);
  update public.profiles set role = 'super_admin' where id = sa;
  update public.profiles set role = 'membre' where id in (m1, m2, m3);
  insert into public.projects (id, name) values (pa, 'ZZ M21 Alpha'), (pb, 'ZZ M21 Beta');
  insert into public.project_members (project_id, user_id) values (pa, m1), (pa, m3), (pb, m2);
  insert into public.tickets (id, project_id, title, assignee_id) values (ta, pa, 'ZZ interne', m3), (tb, pb, 'ZZ beta', null);
  insert into public.tickets (id, project_id, title, source, requester_id, requester_name, requester_email)
    values (demande, pa, 'ZZ demande', 'helpdesk', co, 'ZZ Collab', 'zz.m21.co@kwark.education');
  delete from public.notifications where user_id in (sa, m1, m2, m3, co, c2);
  f1 := ta || '/' || gen_random_uuid() || '.pdf'; f2 := demande || '/' || gen_random_uuid() || '.png'; f3 := demande || '/' || gen_random_uuid() || '.pdf';

  create temp table zz_steps (i int, who uuid, label text, q text, want text) on commit drop;

  -- Mentions
  insert into public.ticket_comments (ticket_id, author_id, body, visibility) values (demande, m1, 'note @ZZ Membre Trois', 'interne') returning id into note;
  insert into public.ticket_comments (ticket_id, author_id, body, visibility) values (demande, m1, 'message public', 'public') returning id into pub;
  insert into zz_steps values
    (1, m1, 'un membre mentionne un collègue du projet dans sa note', format('insert into public.comment_mentions (comment_id, user_id) values (%L, %L)', note, m3), '1'),
    (2, m1, 'il mentionne aussi une super admin', format('insert into public.comment_mentions (comment_id, user_id) values (%L, %L)', note, sa), '1'),
    (3, m1, 'jamais un collaborateur, même demandeur', format('insert into public.comment_mentions (comment_id, user_id) values (%L, %L)', note, co), 'refus'),
    (4, m1, 'jamais un membre d’un autre projet', format('insert into public.comment_mentions (comment_id, user_id) values (%L, %L)', note, m2), 'refus'),
    (5, m1, 'pas de mention dans un message visible du demandeur', format('insert into public.comment_mentions (comment_id, user_id) values (%L, %L)', pub, m3), 'refus'),
    (6, m3, 'personne n’ajoute de mention dans la note d’un autre', format('insert into public.comment_mentions (comment_id, user_id) values (%L, %L)', note, m1), 'refus'),
    (7, m3, 'l’équipe lit les mentions', format('select comment_id, user_id from public.comment_mentions where comment_id = %L', note), '2'),
    (8, co, 'le demandeur ne lit aucune mention', format('select comment_id, user_id from public.comment_mentions where comment_id = %L', note), '0'),
    (9, m2, 'un membre d’un autre projet non plus', format('select comment_id, user_id from public.comment_mentions where comment_id = %L', note), '0'),
    (10, m3, 'personne d’autre que l’auteur ne retire une mention', format('delete from public.comment_mentions where comment_id = %L', note), '0'),
    (11, m1, 'l’application ne peut pas écrire « déjà envoyé par e-mail »', format('update public.comment_mentions set emailed_at = now() where comment_id = %L', note), 'refus'),
    (12, m1, 'liste proposée après « @ » : l’équipe et les super admins, sans soi-même', format('select 1 from public.mentionable_people(%L) where id in (%L, %L, %L, %L, %L)', ta, sa, m1, m2, m3, co), '2'),
    (13, co, 'un collaborateur n’obtient aucun nom', format('select 1 from public.mentionable_people(%L)', demande), '0'),
    (14, m2, 'un membre d’un autre projet non plus (liste)', format('select 1 from public.mentionable_people(%L)', ta), '0'),
    -- Dépôt de fichiers
    (20, m1, 'un membre dépose un fichier sur un ticket de son projet', format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''ticket-attachments'', %L, %L, ''{"size": 1234, "mimetype": "application/pdf"}'')', f1, m1), '1'),
    (21, m2, 'pas un membre d’un autre projet', format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''ticket-attachments'', %L, %L, ''{}'')', ta || '/' || gen_random_uuid() || '.pdf', m2), 'refus'),
    (22, co, 'un collaborateur dépose sur SA demande', format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''ticket-attachments'', %L, %L, ''{"size": 99, "mimetype": "image/png"}'')', f2, co), '1'),
    (23, co, 'pas sur un autre ticket', format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''ticket-attachments'', %L, %L, ''{}'')', ta || '/' || gen_random_uuid() || '.pdf', co), 'refus'),
    (24, m1, 'extension SVG refusée', format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''ticket-attachments'', %L, %L, ''{}'')', ta || '/' || gen_random_uuid() || '.svg', m1), 'refus'),
    (25, m1, 'chemin inattendu refusé', format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''ticket-attachments'', ''../x.pdf'', %L, ''{}'')', m1), 'refus'),
    (26, m3, 'un fichier pas encore rattaché n’est lisible que de la personne qui l’a déposé', format('select 1 from storage.objects where name = %L', f1), '0'),
    -- Lignes
    (30, m1, 'il le rattache au ticket (taille et type fournis par le navigateur : refusés)', format('insert into public.ticket_attachments (ticket_id, kind, name, storage_path, author_id, size_bytes) values (%L, ''fichier'', ''a.pdf'', %L, %L, 1)', ta, f1, m1), 'refus'),
    (31, m1, 'il le rattache au ticket', format('insert into public.ticket_attachments (ticket_id, kind, name, storage_path, author_id) values (%L, ''fichier'', ''a.pdf'', %L, %L)', ta, f1, m1), '1'),
    (32, m3, 'on ne rattache pas le fichier déposé par un autre', format('insert into public.ticket_attachments (ticket_id, kind, name, storage_path, author_id) values (%L, ''fichier'', ''b.png'', %L, %L)', demande, f2, m3), 'refus'),
    (33, co, 'le collaborateur rattache le sien à sa demande', format('insert into public.ticket_attachments (ticket_id, kind, name, storage_path, author_id) values (%L, ''fichier'', ''b.png'', %L, %L)', demande, f2, co), '1'),
    (34, co, 'pas de pièce au nom d’un autre', format('insert into public.ticket_attachments (ticket_id, kind, name, url, author_id) values (%L, ''lien'', ''x'', ''https://exemple.fr'', %L)', demande, m1), 'refus'),
    (35, m1, 'un lien « javascript: » est refusé', format('insert into public.ticket_attachments (ticket_id, kind, name, url, author_id) values (%L, ''lien'', ''x'', ''javascript:alert(1)'', %L)', ta, m1), 'refus'),
    (36, m1, 'un lien https est accepté', format('insert into public.ticket_attachments (ticket_id, kind, name, url, author_id) values (%L, ''lien'', ''Spec'', ''https://exemple.fr/spec'', %L)', demande, m1), '1'),
    (37, m1, 'pièce jointe à sa note interne', format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''ticket-attachments'', %L, %L, ''{"size": 5, "mimetype": "application/pdf"}'')', f3, m1), '1'),
    (38, m1, 'pièce jointe à sa note interne (ligne)', format('insert into public.ticket_attachments (ticket_id, comment_id, kind, name, storage_path, author_id) values (%L, %L, ''fichier'', ''secret.pdf'', %L, %L)', demande, note, f3, m1), '1'),
    (39, m3, 'pas de pièce dans la note d’un autre', format('insert into public.ticket_attachments (ticket_id, comment_id, kind, name, url, author_id) values (%L, %L, ''lien'', ''x'', ''https://exemple.fr'', %L)', demande, note, m3), 'refus'),
    (40, m1, 'pas de note d’un autre ticket', format('insert into public.ticket_attachments (ticket_id, comment_id, kind, name, url, author_id) values (%L, %L, ''lien'', ''x'', ''https://exemple.fr'', %L)', ta, note, m1), 'refus'),
    -- Lecture
    (50, m3, 'l’équipe lit les 3 pièces de la demande', format('select 1 from public.ticket_attachments where ticket_id = %L', demande), '3'),
    (51, co, 'le demandeur en lit 2 : jamais celle de la note interne', format('select 1 from public.ticket_attachments where ticket_id = %L', demande), '2'),
    (52, co, 'ni son fichier', format('select 1 from storage.objects where name = %L', f3), '0'),
    (53, m3, 'l’équipe lit ce fichier', format('select 1 from storage.objects where name = %L', f3), '1'),
    (54, c2, 'un autre collaborateur ne lit rien', 'select 1 from public.ticket_attachments', '0'),
    (55, c2, 'ni aucun fichier', 'select 1 from storage.objects where bucket_id = ''ticket-attachments''', '0'),
    (56, m2, 'un membre d’un autre projet ne lit rien', format('select 1 from public.ticket_attachments where ticket_id in (%L, %L)', ta, demande), '0'),
    (57, m2, 'ni aucun fichier (membre d’un autre projet)', format('select 1 from storage.objects where name in (%L, %L, %L)', f1, f2, f3), '0'),
    (58, sa, 'une super admin lit tout', format('select 1 from public.ticket_attachments where ticket_id in (%L, %L)', ta, demande), '4'),
    -- Modification et suppression
    (60, m1, 'une pièce ne se modifie pas', format('update public.ticket_attachments set name = ''z'' where ticket_id = %L', ta), 'refus'),
    (61, m3, 'on ne supprime pas la pièce d’un autre', format('delete from public.ticket_attachments where ticket_id = %L', ta), '0'),
    (62, co, 'le collaborateur ne supprime que la sienne', format('delete from public.ticket_attachments where ticket_id = %L', demande), '1'),
    (63, sa, 'une super admin supprime celle d’un autre', format('delete from public.ticket_attachments where ticket_id = %L', ta), '1'),
    (64, m1, 'la liste des orphelins est réservée au serveur', 'select * from public.orphan_attachment_files()', 'refus'),
    (65, m1, 'le nettoyage ne se lance pas depuis l’application', 'select public.run_attachment_cleanup_cron()', 'refus'),
    (70, m1, 'seule la personne change sa préférence d’e-mail', format('update public.profiles set notify_mention_email = false where id = %L', m1), '1'),
    (71, sa, 'pas même une super admin', format('update public.profiles set notify_mention_email = true where id = %L', m1), 'refus');

  for r in select * from zz_steps order by i loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.who, 'role', 'authenticated')::text, true);
    ok := false; msg := '';
    begin
      set local role authenticated;
      execute r.q; get diagnostics n = row_count; msg := n::text;
    exception when others then msg := 'refus'; label := sqlerrm; end;
    reset role;
    if msg = r.want then results := array_append(results, 'OK  ' || r.label);
    else results := array_append(results, 'ERR ' || r.label || ' : ' || msg || ' au lieu de ' || r.want || ' ' || coalesce(label, '')); errors := errors + 1; end if;
    label := null;
    -- Taille et type : relus dans Storage
    if r.i = 31 then
      if exists (select 1 from public.ticket_attachments where storage_path = f1 and size_bytes = 1234 and mime_type = 'application/pdf' and author_name = 'ZZ Membre Un')
        then results := array_append(results, 'OK  taille, type et auteur relus par la base'); else results := array_append(results, 'ERR taille, type et auteur relus par la base'); errors := errors + 1; end if;
    end if;
  end loop;

  -- Notifications
  select count(*) into n from public.notifications where type = 'mention' and user_id in (m3, sa) and comment_id = note and message like 'ZZ Membre Un vous a mentionné%';
  if n = 2 then results := array_append(results, 'OK  chaque personne mentionnée est prévenue, avec le lien vers la note'); else results := array_append(results, 'ERR notifications de mention : ' || n); errors := errors + 1; end if;
  select count(*) into n from public.notifications where type = 'piece_jointe' and ticket_id = ta and user_id = m3;
  select count(*) into k from public.notifications where type = 'piece_jointe' and ticket_id = ta and user_id <> m3;
  if n = 1 and k = 0 then results := array_append(results, 'OK  pièce jointe : la personne assignée est prévenue, elle seule'); else results := array_append(results, format('ERR pièce jointe : assignée %s, autres %s', n, k)); errors := errors + 1; end if;
  select count(*) into n from public.notifications where type = 'piece_jointe' and ticket_id = demande and user_id in (sa, m1, m3);
  if n = 3 then results := array_append(results, 'OK  demande sans personne assignée : l’équipe est prévenue de l’ajout du demandeur'); else results := array_append(results, 'ERR équipe prévenue : ' || n); errors := errors + 1; end if;
  select count(*) into n from public.notifications where type = 'piece_jointe' and ticket_id = demande and user_id = co;
  if n = 1 then results := array_append(results, 'OK  le demandeur est prévenu du lien public, pas de la pièce de la note interne'); else results := array_append(results, 'ERR demandeur prévenu : ' || n); errors := errors + 1; end if;

  -- Orphelins et corbeille
  update storage.objects set created_at = now() - interval '2 hours' where name in (f1, f2, f3);
  select count(*) into n from public.orphan_attachment_files() where path in (f1, f2, f3);
  if n = 2 then results := array_append(results, 'OK  les 2 fichiers sans ligne sont repérés comme orphelins, pas l’autre'); else results := array_append(results, 'ERR orphelins : ' || n); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m1, 'role', 'authenticated')::text, true);
  perform public.trash_ticket(demande);
  set local role authenticated;
  select count(*) into n from public.ticket_attachments where ticket_id = demande; select count(*) into k from storage.objects where name = f3;
  reset role;
  if n = 0 and k = 0 then results := array_append(results, 'OK  ticket à la corbeille : ses pièces et ses fichiers ne sont plus lisibles'); else results := array_append(results, format('ERR corbeille : %s lignes, %s fichiers', n, k)); errors := errors + 1; end if;
  delete from public.ticket_comments where id = note;
  select count(*) into n from public.ticket_attachments where comment_id = note;
  if n = 0 and not exists (select 1 from public.comment_mentions where comment_id = note) then results := array_append(results, 'OK  supprimer une note supprime ses mentions et ses pièces'); else results := array_append(results, 'ERR suppression de la note'); errors := errors + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  update public.projects set status = 'archive' where id = pa;
  set local role authenticated; ok := public.can_attach_to_ticket(ta); reset role;
  if not ok then results := array_append(results, 'OK  projet archivé : plus aucun ajout'); else results := array_append(results, 'ERR projet archivé'); errors := errors + 1; end if;
  if (select not public and file_size_limit = 10485760 and not ('image/svg+xml' = any (allowed_mime_types)) from storage.buckets where id = 'ticket-attachments')
    then results := array_append(results, 'OK  bucket privé, 10 Mo, SVG refusés'); else results := array_append(results, 'ERR bucket'); errors := errors + 1; end if;

  raise exception E'RESULTATS_TESTS (% erreur(s))\n%', errors, array_to_string(results, E'\n');
end $$;
