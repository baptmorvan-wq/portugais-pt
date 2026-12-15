-- Fala : table des questions posées à Sardi (collecte anonyme, avec accord de l'utilisateur).
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis « Run ».
-- L'app peut seulement AJOUTER des lignes : personne ne peut les lire ni les effacer depuis l'app.

create table if not exists public.questions_sardi (
  id bigint generated always as identity primary key,
  recu_le timestamptz not null default now(),
  pose_le timestamptz,
  question text not null check (char_length(question) between 1 and 2000),
  contexte text check (char_length(contexte) <= 300),
  origine text check (origine in ('ecrit', 'suggestion', 'vocal')),
  plateforme text check (char_length(plateforme) <= 20),
  appareil text check (char_length(appareil) <= 40)
);

alter table public.questions_sardi enable row level security;

drop policy if exists "l'app ajoute des questions" on public.questions_sardi;
create policy "l'app ajoute des questions" on public.questions_sardi
  for insert to anon with check (true);

revoke all on public.questions_sardi from anon, authenticated;
grant insert on public.questions_sardi to anon;

-- Petit « ping » appelé tous les 3 jours par GitHub (workflow garder-supabase.yml) :
-- un projet gratuit sans activité pendant 7 jours est mis en pause par Supabase.
create or replace function public.ping() returns timestamptz
  language sql stable as $$ select now() $$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon;
