-- =============================================================================
-- M7 - E-mails (Resend) : notes internes / réponses au demandeur, journal des envois,
--      notification d'assignation.
-- Les règles F1 à F6 ne changent pas ; on AJOUTE :
--   * ticket_comments.visibility : 'interne' (équipe seulement) ou 'public' (visible du demandeur)
--   * ticket_comments.email_status / emailed_to : trace d'une réponse envoyée par e-mail
--   * email_logs : un journal de chaque envoi (réservé aux super admins)
--   * type de notification 'assignation' + trigger
-- Les commentaires existants restent visibles comme avant (visibility = 'public').
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Commentaires : visibilité et trace d'envoi
-- -----------------------------------------------------------------------------
alter table public.ticket_comments
  add column visibility text not null default 'public'
    constraint ticket_comments_visibility_check check (visibility in ('interne', 'public')),
  add column email_status text
    constraint ticket_comments_email_status_check check (email_status in ('envoye', 'echec')),
  add column emailed_to text;

comment on column public.ticket_comments.visibility is
  'interne = visible de l''équipe seulement ; public = visible aussi du collaborateur demandeur.';
comment on column public.ticket_comments.email_status is
  'Renseigné par le serveur (Edge Function send-email) quand le commentaire est une réponse envoyée par e-mail.';

-- Un collaborateur ne lit jamais une note interne, et n'en écrit pas.
drop policy "ticket_comments_select" on public.ticket_comments;
create policy "ticket_comments_select"
  on public.ticket_comments for select
  to authenticated
  using (
    (select public.can_read_ticket(ticket_id))
    and (visibility = 'public' or (select public.current_user_role()) <> 'collaborateur')
  );

drop policy "ticket_comments_insert" on public.ticket_comments;
create policy "ticket_comments_insert"
  on public.ticket_comments for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and (select public.can_read_ticket(ticket_id))
    and (visibility = 'public' or (select public.current_user_role()) <> 'collaborateur')
    -- La trace d'envoi n'est écrite que par le serveur (colonnes non accordées ci-dessous).
    and email_status is null and emailed_to is null
  );

-- Une réponse déjà partie par e-mail ne se modifie plus : le fil montrerait autre chose que ce qui a été envoyé.
drop policy "ticket_comments_update" on public.ticket_comments;
create policy "ticket_comments_update"
  on public.ticket_comments for update
  to authenticated
  using (author_id = (select auth.uid()) and email_status is null)
  with check (author_id = (select auth.uid()) and email_status is null);

-- Droits par colonne : l'application choisit la visibilité, jamais la trace d'envoi.
revoke insert on public.ticket_comments from authenticated;
grant insert (ticket_id, author_id, body, visibility) on public.ticket_comments to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Journal des e-mails (écrit par les Edge Functions avec la clé serveur)
-- -----------------------------------------------------------------------------
create table public.email_logs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('accuse_reception', 'reponse_demandeur', 'assignation', 'relance_feuille_de_temps')),
  ticket_id uuid references public.tickets (id) on delete set null,
  to_email text not null,
  subject text not null,
  status text not null check (status in ('envoye', 'echec', 'ignore')),
  error text,
  provider text not null default 'resend',
  provider_id text,
  created_at timestamptz not null default now()
);

comment on table public.email_logs is
  'Un enregistrement par e-mail envoyé (ou en échec) par Cockpit. Lecture : super admins. Écriture : serveur seulement.';

create index email_logs_recent_idx on public.email_logs (created_at desc);
create index email_logs_ticket_kind_idx on public.email_logs (ticket_id, kind, created_at desc);

alter table public.email_logs enable row level security;
revoke all on public.email_logs from anon, authenticated;
grant select on public.email_logs to authenticated;

create policy email_logs_select_admin on public.email_logs
  for select to authenticated using ((select public.is_super_admin()));

-- -----------------------------------------------------------------------------
-- 3. Notification « assignation »
-- -----------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type in ('nouveau_ticket_helpdesk', 'assignation'));

-- À chaque assignation faite par une personne connectée, la personne assignée reçoit une
-- notification (sauf si elle s'assigne elle-même). Les écritures serveur sans personne
-- connectée (données de démo, scripts) ne notifient pas.
create or replace function public.notify_ticket_assigned()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_name text;
begin
  if new.assignee_id is null or v_actor is null or new.assignee_id = v_actor then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.assignee_id is not distinct from old.assignee_id then
    return new;
  end if;

  select coalesce(nullif(btrim(full_name), ''), email) into v_actor_name from public.profiles where id = v_actor;

  insert into public.notifications (user_id, ticket_id, type, message)
  values (
    new.assignee_id, new.id, 'assignation',
    format('%s vous a assigné le ticket #%s : %s', coalesce(v_actor_name, 'Quelqu''un'), new.ticket_number, new.title)
  );
  return new;
end;
$$;

create trigger tickets_notify_assigned
  after insert or update of assignee_id on public.tickets
  for each row execute function public.notify_ticket_assigned();
