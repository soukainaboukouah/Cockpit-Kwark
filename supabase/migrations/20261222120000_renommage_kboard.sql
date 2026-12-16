-- Renommage de l'application : « Cockpit » devient « KBoard ».
-- Seule la donnée visible change : le nom du projet interne des retours (bouton « Signaler »).
-- L'adresse du site, le dépôt et le projet Supabase gardent leur nom.
update public.projects
set name = 'KBoard · Retours plateforme',
    description = 'Retours des équipes sur KBoard : bugs, données manquantes, fonctionnalités manquantes et idées.'
where is_system;

comment on column public.projects.is_system is 'Projet interne géré par KBoard (retours sur la plateforme) : absent du helpdesk public et des feuilles de temps.';
