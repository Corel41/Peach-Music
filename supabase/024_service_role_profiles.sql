-- ============================================================
-- ZYX 024: the server role may read profiles (12/12)
-- service_role had no SELECT on public.profiles, so the reset-password function could not look an account up by its
-- username (403) and reported every account as missing. service_role is only used on the server (Edge functions with
-- the secret key); anon and authenticated keep the column list from 005, so usernames stay hidden from clients.
-- Safe to run again.
-- ============================================================
grant select on public.profiles to service_role;
