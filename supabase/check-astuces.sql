-- « Astuces AutoCAD » (Check 3.92) : astuces avec une capture ou une courte video, visibles par TOUT LE BUREAU
-- (tout compte valide dans Index). A coller UNE FOIS dans Supabase > projet d'Index > SQL Editor > New query > Run.
-- Relancer le script ne casse rien. Chacun ajoute ; seul l'auteur modifie ou supprime sa propre astuce.
--
-- Les images (WebP) et videos (WebM, 20 s au plus, sans son) sont compressees dans le navigateur avant l'envoi.
-- Stockage PRIVE (15 Mo au plus par fichier) : l'appli affiche les fichiers par des liens temporaires.

create table if not exists public.check_astuces (
  id uuid primary key default gen_random_uuid(),
  auteur uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titre text not null check (length(trim(titre)) between 1 and 120),
  commande text not null default '' check (length(commande) <= 60),
  detail text not null default '' check (length(detail) <= 1500),
  sujet text not null default '' check (length(sujet) <= 60),
  media text check (media is null or length(media) <= 200),
  media_type text check (media_type is null or media_type in ('image', 'video')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.check_astuces enable row level security;
revoke all on public.check_astuces from anon;
grant select, insert, update, delete on public.check_astuces to authenticated;

do $$ declare r record; begin
  for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'check_astuces' loop
    execute format('drop policy %I on public.check_astuces', r.policyname);
  end loop;
end $$;

create policy "astuces lecture" on public.check_astuces for select to authenticated
  using (public.is_approved());
create policy "astuces creation" on public.check_astuces for insert to authenticated
  with check (public.is_approved() and auteur = auth.uid());
create policy "astuces modif" on public.check_astuces for update to authenticated
  using (public.is_approved() and auteur = auth.uid()) with check (public.is_approved() and auteur = auth.uid());
create policy "astuces suppression" on public.check_astuces for delete to authenticated
  using (public.is_approved() and auteur = auth.uid());

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'check_astuces') then
    alter publication supabase_realtime add table public.check_astuces;
  end if;
end $$;

-- Stockage prive. Les fichiers sont ranges dans un dossier portant l'identifiant de l'auteur : « <auteur>/<fichier> ».
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('check-astuces', 'check-astuces', false, 15728640, array['image/webp', 'image/jpeg', 'image/png', 'video/webm', 'video/mp4'])
on conflict (id) do update set public = false, file_size_limit = 15728640,
  allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png', 'video/webm', 'video/mp4'];

drop policy if exists "astuces fichiers lecture" on storage.objects;
drop policy if exists "astuces fichiers ajout" on storage.objects;
drop policy if exists "astuces fichiers suppression" on storage.objects;

create policy "astuces fichiers lecture" on storage.objects for select to authenticated
  using (bucket_id = 'check-astuces' and public.is_approved());
create policy "astuces fichiers ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'check-astuces' and public.is_approved() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "astuces fichiers suppression" on storage.objects for delete to authenticated
  using (bucket_id = 'check-astuces' and public.is_approved() and (storage.foldername(name))[1] = auth.uid()::text);
