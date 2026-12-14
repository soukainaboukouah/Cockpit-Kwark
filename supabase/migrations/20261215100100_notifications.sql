-- =============================================================================
-- M3 - Notifications : table, règles d'accès, automatisme « nouveau ticket helpdesk »
-- =============================================================================

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  ticket_id uuid references public.tickets (id) on delete cascade,
  type text not null check (type in ('nouveau_ticket_helpdesk')),
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.notifications is 'Notifications affichées dans la cloche de chaque personne.';

create index notifications_user_recent_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;

-- -----------------------------------------------------------------------------
-- Règles d'accès : chacun voit et modifie uniquement les siennes.
-- Personne ne crée ni ne supprime de notification depuis l'application :
-- elles sont créées par le trigger ci-dessous.
-- -----------------------------------------------------------------------------
alter table public.notifications enable row level security;

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy notifications_update_own on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- Automatisme : à chaque nouveau ticket venu du helpdesk, une notification pour
-- chaque membre du projet et chaque super admin (un collaborateur rattaché par
-- erreur à un projet n'en reçoit pas).
-- -----------------------------------------------------------------------------
create or replace function public.notify_new_helpdesk_ticket()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project text;
begin
  select name into v_project from public.projects where id = new.project_id;

  insert into public.notifications (user_id, ticket_id, type, message)
  select r.id, new.id, 'nouveau_ticket_helpdesk',
         format('Nouvelle demande #%s (%s) : %s', new.ticket_number, coalesce(v_project, 'projet'), new.title)
  from (
    select pr.id
    from public.project_members pm
    join public.profiles pr on pr.id = pm.user_id
    where pm.project_id = new.project_id and pr.role = 'membre'
    union
    select pr.id from public.profiles pr where pr.role = 'super_admin'
  ) r;

  return new;
end;
$$;

create trigger tickets_notify_helpdesk
  after insert on public.tickets
  for each row
  when (new.source = 'helpdesk')
  execute function public.notify_new_helpdesk_ticket();

-- -----------------------------------------------------------------------------
-- Temps réel : la cloche se met à jour sans recharger la page (Supabase Realtime).
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
