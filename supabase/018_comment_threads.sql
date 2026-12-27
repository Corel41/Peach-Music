-- ============================================================
-- ZYX 018: Feed redesign (07/12) — replies to comments and likes on comments
-- Additive only: one new nullable column, one new table. Safe to run more than once.
-- The app works without it (comments stay flat, no comment likes) and uses it as soon as it exists.
-- ============================================================

-- 1) A comment can answer another comment of the same post (null = a top-level comment)
alter table public.post_comments add column if not exists parent_id uuid references public.post_comments (id) on delete cascade;
create index if not exists post_comments_parent on public.post_comments (parent_id);
-- the reply must belong to the same post as the comment it answers
create or replace function public.post_comments_same_post() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.post_comments c where c.id = new.parent_id and c.post_id = new.post_id
  ) then
    raise exception 'reply must belong to the same post';
  end if;
  return new;
end;
$$;
drop trigger if exists post_comments_same_post on public.post_comments;
create trigger post_comments_same_post before insert on public.post_comments
  for each row execute function public.post_comments_same_post();
grant insert (parent_id) on public.post_comments to authenticated;

-- 2) Likes on comments
create table if not exists public.comment_likes (
  comment_id uuid not null references public.post_comments (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists comment_likes_user on public.comment_likes (user_id);
alter table public.comment_likes enable row level security;
drop policy if exists "comment likes: public" on public.comment_likes;
create policy "comment likes: public" on public.comment_likes for select using (true);
drop policy if exists "comment likes: own insert" on public.comment_likes;
create policy "comment likes: own insert" on public.comment_likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "comment likes: own delete" on public.comment_likes;
create policy "comment likes: own delete" on public.comment_likes for delete to authenticated using (user_id = auth.uid());
grant select on public.comment_likes to anon, authenticated;
grant insert (comment_id), delete on public.comment_likes to authenticated;
