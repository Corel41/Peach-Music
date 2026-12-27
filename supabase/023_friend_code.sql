-- ============================================================
-- ZYX 023: friend code = the account's username (11/12)
--  - user_by_username: someone who was given a code (zyx/<username>) gets that person's id; nothing else is returned
--    and usernames still cannot be listed or read from the profiles table (see 005)
--  - change_username: the owner picks a new username (it stays unique; it is also the sign-in name)
-- Run after 022. Safe to run again.
-- ============================================================

create or replace function public.user_by_username(p_username text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.profiles where username = lower(trim(p_username));
$$;
revoke all on function public.user_by_username(text) from public, anon;
grant execute on function public.user_by_username(text) to authenticated;

-- Returns: ok / same / taken / invalid / unauthorized
create or replace function public.change_username(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  u text := lower(trim(p_username));
begin
  if auth.uid() is null then
    return 'unauthorized';
  end if;
  if u is null or u !~ '^[a-z0-9_.]{3,20}$' then
    return 'invalid';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and username = u) then
    return 'same';
  end if;
  update public.profiles set username = u where id = auth.uid();
  if not found then
    return 'unauthorized';
  end if;
  return 'ok';
exception when unique_violation then
  return 'taken';
end;
$$;
revoke all on function public.change_username(text) from public, anon;
grant execute on function public.change_username(text) to authenticated;
