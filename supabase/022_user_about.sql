-- ============================================================
-- ZYX 022: what the first-run questions collect (11/12)
-- Country, age group and occupation, asked once after sign-in. Used for recommendations and for knowing who uses
-- ZYX; never shown on a profile, so they live in their own table that nobody can read directly: the two functions
-- below are the only way in (set your own row, read your own row).
-- ============================================================

create table if not exists public.user_about (
  user_id uuid primary key references auth.users (id) on delete cascade,
  country text,
  age_group text,
  occupation text,
  language text,
  updated_at timestamptz not null default now()
);

alter table public.user_about enable row level security;
revoke all on public.user_about from anon, authenticated;

-- Save the answers of the signed-in account. A skipped question arrives as null and is stored as null.
create or replace function public.set_about(p_country text, p_age_group text, p_occupation text, p_language text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_country is not null and p_country !~ '^[A-Z]{2}$' then
    raise exception 'bad country';
  end if;
  if p_age_group is not null and p_age_group not in ('u18', '18_24', '25_34', '35p') then
    raise exception 'bad age group';
  end if;
  if p_occupation is not null and p_occupation not in ('student', 'working', 'between', 'na') then
    raise exception 'bad occupation';
  end if;
  if p_language is not null and p_language not in ('vi', 'en') then
    raise exception 'bad language';
  end if;
  insert into public.user_about (user_id, country, age_group, occupation, language, updated_at)
  values (auth.uid(), p_country, p_age_group, p_occupation, p_language, now())
  on conflict (user_id) do update
    set country = excluded.country,
        age_group = excluded.age_group,
        occupation = excluded.occupation,
        language = excluded.language,
        updated_at = now();
end;
$$;

-- The signed-in account's own answers, or null when it was never asked (a new phone then asks once)
create or replace function public.my_about()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select to_jsonb(a) - 'user_id' from public.user_about a where a.user_id = auth.uid();
$$;

revoke all on function public.set_about(text, text, text, text) from public, anon;
revoke all on function public.my_about() from public, anon;
grant execute on function public.set_about(text, text, text, text) to authenticated;
grant execute on function public.my_about() to authenticated;

-- Forgot password (functions/reset-password): find the account of an email. Only the service key may call it.
create or replace function public.user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1;
$$;

revoke all on function public.user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.user_id_by_email(text) to service_role;
