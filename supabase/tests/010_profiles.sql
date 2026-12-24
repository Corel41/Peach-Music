begin;

select plan(22);

-- Tables
select has_table('public', 'profiles', 'profiles exists');
select has_table('public', 'user_preferences', 'user_preferences exists');
select has_table('public', 'user_favorite_artists', 'user_favorite_artists exists');
select has_table('public', 'user_favorite_genres', 'user_favorite_genres exists');
select has_table('public', 'admin_roles', 'admin_roles exists');
select has_table('public', 'system_settings', 'system_settings exists');
select has_table('public', 'system_events', 'system_events exists');

-- Signup trigger creates a profile and default preferences.
insert into auth.users (id, email)
values ('11111111-1111-1111-1111-111111111111', 'a@example.com');

select is(
  (select count(*)::int from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  1, 'signup creates profile');
select is(
  (select count(*)::int from public.user_preferences where user_id = '11111111-1111-1111-1111-111111111111'),
  1, 'signup creates default preferences');
select is(
  (select username from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  null::text, 'new profile has no username');

insert into auth.users (id, email, raw_user_meta_data)
values ('22222222-2222-2222-2222-222222222222', 'b@example.com', '{"username":"sauti"}');

select is(
  (select username from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  'sauti', 'signup stores the chosen username');

select throws_ok(
  $$ update public.profiles set username = 'sauti' where id = '11111111-1111-1111-1111-111111111111' $$,
  '23505', 'duplicate username is rejected');

-- RLS as user A
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is(
  (select count(*)::int from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  1, 'authenticated user can read another profile');

update public.profiles set display_name = 'x' where id = '22222222-2222-2222-2222-222222222222';
select is(
  (select display_name from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  'b', 'user A cannot update user B profile');

update public.profiles set display_name = 'User A' where id = '11111111-1111-1111-1111-111111111111';
select is(
  (select display_name from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'User A', 'user can update own profile');

select is(
  (select count(*)::int from public.admin_roles),
  0, 'non-admin sees no admin_roles');

select throws_ok(
  $$ insert into public.admin_roles (user_id, role) values ('11111111-1111-1111-1111-111111111111', 'admin') $$,
  '42501', 'non-admin cannot insert admin_roles');

select throws_ok(
  $$ insert into public.system_events (type) values ('spoof') $$,
  '42501', 'authenticated user cannot insert system_events');

-- Promote user A as superuser, then check admin visibility.
reset role;
insert into public.admin_roles (user_id, role) values ('11111111-1111-1111-1111-111111111111', 'owner');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is(
  (select count(*)::int from public.admin_roles),
  1, 'admin sees admin_roles');
select is(
  (select public.is_admin()),
  true, 'is_admin is true for a holder of an admin_roles row');

-- Preferences: user A can read/write own row, cannot touch user B's.
reset role;
insert into public.user_preferences (user_id) values ('22222222-2222-2222-2222-222222222222')
  on conflict (user_id) do nothing;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is(
  (select count(*)::int from public.user_preferences),
  1, 'user A sees only own preferences');

update public.user_preferences set autoplay = false where user_id = '11111111-1111-1111-1111-111111111111';
select is(
  (select autoplay from public.user_preferences where user_id = '11111111-1111-1111-1111-111111111111'),
  false, 'user A can update own preferences');

select * from finish();

rollback;
