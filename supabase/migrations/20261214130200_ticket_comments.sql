-- =============================================================================
-- M2 - Commentaires de tickets
-- =============================================================================

create table public.ticket_comments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  -- Nom de l'auteur au moment du commentaire, rempli par le serveur. Il permet d'afficher
  -- l'auteur à des personnes qui n'ont pas le droit de lire son profil (RLS de F1).
  author_name text not null default '',
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ticket_comments_body_length check (char_length(btrim(body)) between 1 and 5000)
);

create index ticket_comments_ticket_idx on public.ticket_comments (ticket_id, created_at);

-- -----------------------------------------------------------------------------
-- Qui peut travailler sur un projet : une super admin, ou un MEMBRE du projet.
-- Un collaborateur rattaché à un projet par erreur n'obtient aucun droit d'écriture.
-- -----------------------------------------------------------------------------
create or replace function public.can_work_on_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin()
    or (public.current_user_role() = 'membre' and public.is_project_member(p_project_id));
$$;

create or replace function public.project_is_active(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select status = 'actif' from public.projects where id = p_project_id), false);
$$;

-- Qui peut lire un ticket (et donc ses commentaires) : l'équipe du projet
-- et le collaborateur qui a fait la demande.
create or replace function public.can_read_ticket(p_ticket_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tickets t
    where t.id = p_ticket_id
      and (public.can_work_on_project(t.project_id) or t.requester_id = auth.uid())
  );
$$;

revoke all on function public.can_work_on_project(uuid) from public, anon;
revoke all on function public.project_is_active(uuid) from public, anon;
revoke all on function public.can_read_ticket(uuid) from public, anon;
grant execute on function public.can_work_on_project(uuid) to authenticated;
grant execute on function public.project_is_active(uuid) to authenticated;
grant execute on function public.can_read_ticket(uuid) to authenticated;

-- Automatismes : nom de l'auteur rempli par le serveur, dates tenues à jour.
create or replace function public.ticket_comments_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    select coalesce(nullif(btrim(full_name), ''), email) into new.author_name
    from public.profiles where id = new.author_id;
    new.author_name := coalesce(new.author_name, '');
  else
    new.id := old.id;
    new.ticket_id := old.ticket_id;
    new.author_id := old.author_id;
    new.author_name := old.author_name;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger ticket_comments_before_write
  before insert or update on public.ticket_comments
  for each row execute function public.ticket_comments_before_write();

-- RLS activée (politiques dans la migration suivante) et droits par colonne.
alter table public.ticket_comments enable row level security;

revoke all on public.ticket_comments from anon, authenticated;
grant select on public.ticket_comments to authenticated;
grant insert (ticket_id, author_id, body) on public.ticket_comments to authenticated;
grant update (body) on public.ticket_comments to authenticated;
grant delete on public.ticket_comments to authenticated;
