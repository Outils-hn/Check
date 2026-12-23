-- « Fiche projet » (Check 3.103) : les infos essentielles d'un projet (adresse, contacts, choix techniques),
-- visibles et modifiables par l'EQUIPE du projet uniquement. A coller UNE FOIS dans
-- Supabase > projet d'Index > SQL Editor > New query > Run. Relancer le script ne casse rien.

create table if not exists public.check_infos (
  id uuid primary key default gen_random_uuid(),
  projet_id uuid not null references public.check_projets(id) on delete cascade,
  groupe text not null check (groupe in ('chantier', 'contacts', 'technique')),
  theme text not null default '' check (length(theme) <= 40),
  libelle text not null default '' check (length(libelle) <= 60),
  valeur text not null check (length(trim(valeur)) between 1 and 150),
  ordre integer not null default 0,
  modifie_par uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
-- Check 3.104 : fiche technique d'Index liee a une info (identifiant et nom de la fiche, facultatif)
alter table public.check_infos add column if not exists fiche_id text check (fiche_id is null or length(fiche_id) <= 60);
alter table public.check_infos add column if not exists fiche_nom text check (fiche_nom is null or length(fiche_nom) <= 300);
create index if not exists check_infos_projet on public.check_infos (projet_id);

alter table public.check_infos enable row level security;
revoke all on public.check_infos from anon;
grant select, insert, update, delete on public.check_infos to authenticated;

drop policy if exists "infos lecture" on public.check_infos;
drop policy if exists "infos creation" on public.check_infos;
drop policy if exists "infos modif" on public.check_infos;
drop policy if exists "infos suppression" on public.check_infos;

create policy "infos lecture" on public.check_infos for select to authenticated
  using (public.is_approved() and public.check_est_membre(projet_id));
create policy "infos creation" on public.check_infos for insert to authenticated
  with check (public.is_approved() and public.check_est_membre(projet_id) and modifie_par = auth.uid());
create policy "infos modif" on public.check_infos for update to authenticated
  using (public.is_approved() and public.check_est_membre(projet_id))
  with check (public.is_approved() and public.check_est_membre(projet_id) and modifie_par = auth.uid());
create policy "infos suppression" on public.check_infos for delete to authenticated
  using (public.is_approved() and public.check_est_membre(projet_id));
