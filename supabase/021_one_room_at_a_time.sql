-- One live room at a time per user (08/12).
-- Hosting: already enforced (create_room ends the host's previous room, unique index rooms_live_host).
-- Listening: joining a room now leaves any other live room the user is in, and a user who is hosting a live room
-- cannot join someone else's (error 'hosting'; end your own room first).
create or replace function public.join_room(p_code text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare me record; r public.rooms; other uuid;
begin
  select * into me from public.room_me();
  if me.uid is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  if (select count(*) from public.room_code_attempts where user_id = me.uid and at > now() - interval '1 minute') >= 5 then
    return jsonb_build_object('error', 'too_many_attempts');
  end if;
  select * into r from public.rooms where code = p_code and ended_at is null;
  if r.id is null then
    insert into public.room_code_attempts (user_id) values (me.uid);
    return jsonb_build_object('error', 'not_found');
  end if;
  if r.host_id <> me.uid and exists (select 1 from public.rooms where host_id = me.uid and ended_at is null) then
    return jsonb_build_object('error', 'hosting');
  end if;
  for other in
    select m.room_id from public.room_members m join public.rooms x on x.id = m.room_id
    where m.user_id = me.uid and m.room_id <> r.id and x.ended_at is null and not m.is_host
  loop
    perform public.leave_room(other);
  end loop;
  if not exists (select 1 from public.room_members where room_id = r.id and user_id = me.uid) then
    if (select count(*) from public.room_members where room_id = r.id) >= 50 then return jsonb_build_object('error', 'full'); end if;
    insert into public.room_members (room_id, user_id, name, avatar, is_host) values (r.id, me.uid, me.name, me.avatar, me.uid = r.host_id);
    insert into public.room_messages (room_id, user_id, name, avatar, kind) values (r.id, me.uid, me.name, me.avatar, 'join');
    perform public.room_recount(r.id);
  else
    update public.room_members set seen_at = now() where room_id = r.id and user_id = me.uid;
  end if;
  return public.room_json(r.id);
end $function$;
