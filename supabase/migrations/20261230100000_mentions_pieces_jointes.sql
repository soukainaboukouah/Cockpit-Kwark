-- =============================================================================
-- V2 lot 3 - Mentions dans les notes internes, pièces jointes (fichiers et liens), notifications associées.
-- Migration additive : deux tables, un bucket Storage privé, deux colonnes, des contraintes élargies.
-- Avant d'appliquer : npm run db:backup.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Listes de valeurs élargies et nouvelles colonnes
-- -----------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type in ('nouveau_ticket_helpdesk', 'assignation', 'relance_feuille_de_temps', 'mention', 'piece_jointe'));

-- La cloche mène directement à la note concernée ; si la note est supprimée, sa notification disparaît avec elle.
alter table public.notifications add column comment_id uuid references public.ticket_comments (id) on delete cascade;
create index notifications_comment_id_idx on public.notifications (comment_id);

alter table public.email_logs drop constraint email_logs_kind_check;
alter table public.email_logs
  add constraint email_logs_kind_check
  check (kind in ('accuse_reception', 'reponse_demandeur', 'assignation', 'relance_feuille_de_temps', 'mention'));

alter table public.automation_runs drop constraint automation_runs_task_check;
alter table public.automation_runs
  add constraint automation_runs_task_check
  check (task in ('relance_feuilles_de_temps', 'purge_corbeille', 'nettoyage_pieces_jointes'));

alter table public.profiles add column notify_mention_email boolean not null default true;
comment on column public.profiles.notify_mention_email is 'Recevoir un e-mail quand on est mentionné dans une note interne (Mon profil).';
grant select (notify_mention_email) on public.profiles to authenticated;
grant update (notify_mention_email) on public.profiles to authenticated;

create or replace function public.profiles_a_personal_fields_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.uid() <> new.id and (
       new.first_name is distinct from old.first_name
    or new.last_name is distinct from old.last_name
    or new.job_title is distinct from old.job_title
    or new.weekly_target_minutes is distinct from old.weekly_target_minutes
    or new.notify_assignment_email is distinct from old.notify_assignment_email
    or new.notify_reminder_email is distinct from old.notify_reminder_email
    or new.notify_mention_email is distinct from old.notify_mention_email
    or new.landing_page is distinct from old.landing_page
  ) then
    raise exception 'Seule la personne concernée peut modifier ces informations de profil.';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Mentions : seulement dans les notes internes, seulement des personnes qui peuvent les lire
-- -----------------------------------------------------------------------------
create table public.comment_mentions (
  comment_id uuid not null references public.ticket_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null default '',
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
comment on table public.comment_mentions is 'Personnes mentionnées (@) dans une note interne. label = nom affiché au moment de la mention.';
create index comment_mentions_user_idx on public.comment_mentions (user_id);

create or replace function public.comment_mentions_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visibility text;
  v_project uuid;
begin
  select c.visibility, t.project_id into v_visibility, v_project
  from public.ticket_comments c join public.tickets t on t.id = c.ticket_id where c.id = new.comment_id;
  if v_visibility is distinct from 'interne' then
    raise exception 'On ne peut mentionner quelqu’un que dans une note interne.';
  end if;
  select coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)) into new.label
  from public.profiles p
  where p.id = new.user_id
    and (p.role = 'super_admin'
      or (p.role = 'membre' and exists (select 1 from public.project_members m where m.project_id = v_project and m.user_id = p.id)));
  if new.label is null then
    raise exception 'Cette personne ne fait pas partie de l’équipe du projet : elle ne pourrait pas lire la note.';
  end if;
  new.created_at := now();
  new.emailed_at := null;
  return new;
end;
$$;
create trigger comment_mentions_before_insert before insert on public.comment_mentions
  for each row execute function public.comment_mentions_before_insert();

create or replace function public.notify_comment_mention()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, ticket_id, comment_id, type, message)
  select new.user_id, t.id, c.id, 'mention',
         format('%s vous a mentionné(e) dans le ticket #%s : %s', coalesce(nullif(c.author_name, ''), 'Quelqu’un'), t.ticket_number, t.title)
  from public.ticket_comments c join public.tickets t on t.id = c.ticket_id
  where c.id = new.comment_id and c.author_id is distinct from new.user_id;
  return null;
end;
$$;
create trigger comment_mentions_notify after insert on public.comment_mentions
  for each row execute function public.notify_comment_mention();

alter table public.comment_mentions enable row level security;
revoke all on public.comment_mentions from anon, authenticated;
grant select (comment_id, user_id, label, created_at) on public.comment_mentions to authenticated;
grant insert (comment_id, user_id) on public.comment_mentions to authenticated;
grant delete on public.comment_mentions to authenticated;

-- La sous-requête passe par la RLS des commentaires : qui lit la note lit ses mentions (jamais un collaborateur).
create policy comment_mentions_select on public.comment_mentions for select to authenticated
  using (exists (select 1 from public.ticket_comments c where c.id = comment_mentions.comment_id));
create policy comment_mentions_insert on public.comment_mentions for insert to authenticated
  with check (exists (select 1 from public.ticket_comments c where c.id = comment_mentions.comment_id and c.author_id = (select auth.uid()) and c.visibility = 'interne'));
create policy comment_mentions_delete on public.comment_mentions for delete to authenticated
  using (exists (select 1 from public.ticket_comments c where c.id = comment_mentions.comment_id and c.author_id = (select auth.uid())));

-- -----------------------------------------------------------------------------
-- 3. Pièces jointes : fichier (bucket privé) ou lien, sur le ticket ou sur un commentaire
-- -----------------------------------------------------------------------------
create table public.ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  comment_id uuid references public.ticket_comments (id) on delete cascade,
  kind text not null check (kind in ('fichier', 'lien')),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  storage_path text unique,
  url text check (url ~* '^https?://[^\s]+$' and char_length(url) <= 2000),
  mime_type text,
  size_bytes bigint,
  author_id uuid references public.profiles (id) on delete set null,
  author_name text not null default '',
  created_at timestamptz not null default now(),
  constraint ticket_attachments_kind_fields check (
    (kind = 'fichier' and storage_path is not null and url is null) or (kind = 'lien' and url is not null and storage_path is null))
);
comment on table public.ticket_attachments is
  'Pièces jointes d''un ticket : fichier du bucket privé ticket-attachments, ou lien. comment_id vide = jointe au ticket. Taille et type relus dans Storage, jamais fournis par le navigateur.';
create index ticket_attachments_ticket_idx on public.ticket_attachments (ticket_id, created_at);
create index ticket_attachments_comment_idx on public.ticket_attachments (comment_id);
create index ticket_attachments_author_idx on public.ticket_attachments (author_id);

create or replace function public.ticket_attachments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb;
begin
  new.created_at := now();
  new.name := btrim(new.name);
  select coalesce(nullif(btrim(full_name), ''), email) into new.author_name from public.profiles where id = new.author_id;
  new.author_name := coalesce(new.author_name, '');
  new.mime_type := null;
  new.size_bytes := null;
  if new.comment_id is not null and not exists (select 1 from public.ticket_comments c where c.id = new.comment_id and c.ticket_id = new.ticket_id) then
    raise exception 'Ce commentaire n’appartient pas à ce ticket.';
  end if;
  if (select count(*) from public.ticket_attachments a where a.ticket_id = new.ticket_id) >= 50 then
    raise exception 'Ce ticket a déjà 50 pièces jointes, le maximum.';
  end if;
  if new.kind = 'fichier' then
    if new.storage_path is null or split_part(new.storage_path, '/', 1) <> new.ticket_id::text then
      raise exception 'Fichier introuvable pour ce ticket.';
    end if;
    select o.metadata into v_meta from storage.objects o
    where o.bucket_id = 'ticket-attachments' and o.name = new.storage_path
      and (auth.uid() is null or o.owner_id = auth.uid()::text);
    if v_meta is null then
      raise exception 'Le fichier n’a pas été reçu. Réessayez.';
    end if;
    new.mime_type := v_meta ->> 'mimetype';
    new.size_bytes := (v_meta ->> 'size')::bigint;
  end if;
  return new;
end;
$$;
create trigger ticket_attachments_before_insert before insert on public.ticket_attachments
  for each row execute function public.ticket_attachments_before_insert();

-- Qui est prévenu : la personne assignée ; à défaut, l'équipe quand l'ajout vient du demandeur ; et le demandeur
-- (s'il a un compte) quand la pièce lui est visible. Plusieurs fichiers d'affilée = une seule notification.
create or replace function public.notify_ticket_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.tickets%rowtype;
  v_internal boolean := false;
  v_message text;
begin
  if auth.uid() is null then return null; end if;
  select * into t from public.tickets where id = new.ticket_id;
  if new.comment_id is not null then
    select c.visibility = 'interne' into v_internal from public.ticket_comments c where c.id = new.comment_id;
  end if;
  v_message := format('%s a ajouté une pièce jointe au ticket #%s : %s', coalesce(nullif(new.author_name, ''), 'Quelqu’un'), t.ticket_number, t.title);
  insert into public.notifications (user_id, ticket_id, comment_id, type, message)
  select r.user_id, t.id, new.comment_id, 'piece_jointe', v_message
  from (
    select t.assignee_id as user_id where t.assignee_id is not null
    union
    select t.requester_id where t.requester_id is not null and not v_internal
    union
    select p.id from public.profiles p
    where t.assignee_id is null and new.author_id = t.requester_id
      and (p.role = 'super_admin'
        or (p.role = 'membre' and exists (select 1 from public.project_members m where m.project_id = t.project_id and m.user_id = p.id)))
  ) r
  where r.user_id is distinct from new.author_id
    and not exists (select 1 from public.comment_mentions cm where cm.comment_id = new.comment_id and cm.user_id = r.user_id)
    and not exists (
      select 1 from public.notifications n
      where n.user_id = r.user_id and n.ticket_id = t.id and n.type = 'piece_jointe' and n.read_at is null and n.created_at > now() - interval '10 minutes');
  return null;
end;
$$;
create trigger ticket_attachments_notify after insert on public.ticket_attachments
  for each row execute function public.notify_ticket_attachment();

-- Peut-on ajouter une pièce à ce ticket ? L'équipe du projet, et un collaborateur sur SES demandes ; projet actif seulement.
create or replace function public.can_attach_to_ticket(p_ticket_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.tickets t
    where t.id = p_ticket_id and t.deleted_at is null
      and public.project_is_active(t.project_id)
      and (public.can_work_on_project(t.project_id) or t.requester_id = auth.uid()));
$$;

alter table public.ticket_attachments enable row level security;
revoke all on public.ticket_attachments from anon, authenticated;
grant select, delete on public.ticket_attachments to authenticated;
grant insert (ticket_id, comment_id, kind, name, storage_path, url, author_id) on public.ticket_attachments to authenticated;

-- Mêmes règles que le ticket (et que la note) : les sous-requêtes passent par leur RLS.
create policy ticket_attachments_select on public.ticket_attachments for select to authenticated
  using (
    exists (select 1 from public.tickets t where t.id = ticket_attachments.ticket_id)
    and (comment_id is null or exists (select 1 from public.ticket_comments c where c.id = ticket_attachments.comment_id)));
create policy ticket_attachments_insert on public.ticket_attachments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.can_attach_to_ticket(ticket_id)
    and (comment_id is null or exists (
      select 1 from public.ticket_comments c where c.id = ticket_attachments.comment_id and c.author_id = (select auth.uid()) and c.email_status is null)));
create policy ticket_attachments_delete on public.ticket_attachments for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_super_admin()));

-- -----------------------------------------------------------------------------
-- 4. Bucket Storage privé et ses règles, calquées sur celles du ticket
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ticket-attachments', 'ticket-attachments', false, 10485760, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Chemin attendu : {ticket}/{identifiant}.{extension connue}. 100 dépôts par personne et par heure au maximum.
create or replace function public.can_upload_attachment(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_path !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(pdf|png|jpg|jpeg|gif|webp|doc|docx|xls|xlsx)$' then
    return false;
  end if;
  if not public.can_attach_to_ticket(split_part(p_path, '/', 1)::uuid) then return false; end if;
  return (select count(*) from storage.objects o
          where o.bucket_id = 'ticket-attachments' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '1 hour') < 100;
end;
$$;

-- Un fichier sans ligne (dépôt en cours, ou ligne déjà supprimée) n'est accessible qu'à la personne qui l'a déposé et aux super admins.
create or replace function public.attachment_is_registered(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.ticket_attachments a where a.storage_path = p_path);
$$;

create policy ticket_attachments_files_select on storage.objects for select to authenticated
  using (bucket_id = 'ticket-attachments' and (
    exists (select 1 from public.ticket_attachments a where a.storage_path = objects.name)
    or (not public.attachment_is_registered(objects.name) and (objects.owner_id = (select auth.uid())::text or (select public.is_super_admin())))));
create policy ticket_attachments_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ticket-attachments' and public.can_upload_attachment(objects.name));
create policy ticket_attachments_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ticket-attachments' and not public.attachment_is_registered(objects.name)
    and (objects.owner_id = (select auth.uid())::text or (select public.is_super_admin())));

-- -----------------------------------------------------------------------------
-- 5. Nettoyage des fichiers orphelins (ticket ou note supprimés) : chaque nuit, par l'Edge Function cleanup-attachments
-- -----------------------------------------------------------------------------
create or replace function public.orphan_attachment_files()
returns table (path text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'ticket-attachments' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.ticket_attachments a where a.storage_path = o.name)
  order by o.created_at limit 1000;
$$;

create or replace function public.run_attachment_cleanup_cron()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret text;
begin
  select value into secret from public.internal_secrets where name = 'cron_secret';
  perform net.http_post(
    url := 'https://xhoeggbqzrxdlclchrud.supabase.co/functions/v1/cleanup-attachments',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
end;
$$;

revoke all on function public.comment_mentions_before_insert(), public.notify_comment_mention(), public.ticket_attachments_before_insert(),
  public.notify_ticket_attachment(), public.orphan_attachment_files(), public.run_attachment_cleanup_cron() from public, anon, authenticated;
grant execute on function public.orphan_attachment_files() to service_role;
revoke all on function public.can_attach_to_ticket(uuid), public.can_upload_attachment(text), public.attachment_is_registered(text) from public, anon;
grant execute on function public.can_attach_to_ticket(uuid), public.can_upload_attachment(text), public.attachment_is_registered(text) to authenticated;

select cron.schedule('nettoyage-pieces-jointes', '45 3 * * *', 'select public.run_attachment_cleanup_cron()');

alter publication supabase_realtime add table public.comment_mentions, public.ticket_attachments;
