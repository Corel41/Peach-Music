-- 020 (08/12): in-app notifications (no push yet). One row per thing that happened to a user, written by triggers
-- (security definer), never by the app: someone follows you, reposts or comments on your post, or someone you
-- follow goes live in a public room. The app reads its own rows and marks them read; nobody else can see them.
-- Donation milestones are not rows here: the app shows them from donation_milestones.reached_at.
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('follow', 'repost', 'comment', 'live')),
  actor_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid,
  room_id uuid,
  body text check (body is null or char_length(body) <= 200),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user_new on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
drop policy if exists "notifications: my own" on public.notifications;
create policy "notifications: my own" on public.notifications for select to authenticated using (user_id = auth.uid());
grant select on public.notifications to authenticated;

-- mark everything (or one row) read
create or replace function public.read_notifications(p_id bigint default null)
returns void language sql volatile security definer set search_path = public as $$
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_id is null or id = p_id);
$$;
revoke all on function public.read_notifications(bigint) from public, anon;
grant execute on function public.read_notifications(bigint) to authenticated;

-- triggers ---------------------------------------------------------------------------------------------------------
create or replace function public.notify_follow() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.follower = new.followee then return new; end if;
  -- following again after an unfollow does not stack up rows
  delete from public.notifications where user_id = new.followee and actor_id = new.follower and kind = 'follow';
  insert into public.notifications (user_id, kind, actor_id) values (new.followee, 'follow', new.follower);
  return new;
end $$;
drop trigger if exists notify_follow on public.follows;
create trigger notify_follow after insert on public.follows for each row execute function public.notify_follow();

create or replace function public.notify_repost() returns trigger language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  select user_id into owner from public.posts where id = new.post_id;
  if owner is null or owner = new.user_id then return new; end if;
  delete from public.notifications where user_id = owner and actor_id = new.user_id and kind = 'repost' and post_id = new.post_id;
  insert into public.notifications (user_id, kind, actor_id, post_id) values (owner, 'repost', new.user_id, new.post_id);
  return new;
end $$;
drop trigger if exists notify_repost on public.reposts;
create trigger notify_repost after insert on public.reposts for each row execute function public.notify_repost();

create or replace function public.notify_comment() returns trigger language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  select user_id into owner from public.posts where id = new.post_id;
  if owner is null or owner = new.user_id then return new; end if;
  insert into public.notifications (user_id, kind, actor_id, post_id, body) values (owner, 'comment', new.user_id, new.post_id, left(new.body, 200));
  return new;
end $$;
drop trigger if exists notify_comment on public.post_comments;
create trigger notify_comment after insert on public.post_comments for each row execute function public.notify_comment();

-- a public room going live tells the host's followers (private rooms tell nobody)
create or replace function public.notify_live() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.privacy <> 'public' then return new; end if;
  insert into public.notifications (user_id, kind, actor_id, room_id, body)
  select f.follower, 'live', new.host_id, new.id, left(new.name, 200) from public.follows f where f.followee = new.host_id;
  return new;
end $$;
drop trigger if exists notify_live on public.rooms;
create trigger notify_live after insert on public.rooms for each row execute function public.notify_live();

-- the trigger functions are only for triggers
revoke all on function public.notify_follow(), public.notify_repost(), public.notify_comment(), public.notify_live() from public, anon, authenticated;
