-- V2 lot 3 - Personnes que l'on peut mentionner sur un ticket : les membres du projet et les super admins.
-- Un membre ne lit pas le profil d'une super admin hors de ses projets : cette fonction ne donne que le nom et le rôle,
-- et seulement à l'équipe du projet (rien pour un collaborateur).
create or replace function public.mentionable_people(p_ticket_id uuid)
returns table (id uuid, name text, role public.user_role)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)), p.role
  from public.tickets t
  join public.profiles p on p.role = 'super_admin'
    or (p.role = 'membre' and exists (select 1 from public.project_members m where m.project_id = t.project_id and m.user_id = p.id))
  where t.id = p_ticket_id and t.deleted_at is null and p.id <> auth.uid()
    and public.can_work_on_project(t.project_id)
  order by 2;
$$;
revoke all on function public.mentionable_people(uuid) from public, anon;
grant execute on function public.mentionable_people(uuid) to authenticated;
