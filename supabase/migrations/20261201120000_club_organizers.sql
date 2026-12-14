-- Club organizers: a person asks to organise a club's sessions, the operator approves them in
-- Supabase (update status to 'APPROVED'), and approved organizers can post a weekly series
-- (up to 12 sessions) in one go. Sessions carry the club's slug and a shared series id.

alter table public.workout_slots
  add column club_slug text check (club_slug is null or char_length(club_slug) between 1 and 80),
  add column series_id uuid;
--> statement-breakpoint
create index workout_slots_club_idx on public.workout_slots (club_slug, date) where club_slug is not null;
--> statement-breakpoint
create index workout_slots_series_idx on public.workout_slots (series_id) where series_id is not null;
--> statement-breakpoint

create type public.organizer_status as enum ('PENDING', 'APPROVED');
--> statement-breakpoint

create table public.club_organizers (
  club_slug text not null check (char_length(club_slug) between 1 and 80),
  user_id uuid not null references auth.users (id) on delete cascade,
  status public.organizer_status not null default 'PENDING',
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (club_slug, user_id)
);
--> statement-breakpoint
alter table public.club_organizers enable row level security;
--> statement-breakpoint
-- You see your own requests; only the operator (service role / SQL editor) approves them.
create policy "Organizers see their own requests"
  on public.club_organizers for select to authenticated
  using ((select auth.uid()) = user_id);
--> statement-breakpoint
create policy "Anyone signed in may ask to organise"
  on public.club_organizers for insert to authenticated
  with check ((select auth.uid()) = user_id and status = 'PENDING');
--> statement-breakpoint
grant select on public.club_organizers to authenticated;
--> statement-breakpoint
grant insert (club_slug, user_id, note) on public.club_organizers to authenticated;
--> statement-breakpoint

create or replace function private.is_club_organizer(p_club text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.club_organizers o
     where o.club_slug = p_club and o.user_id = (select auth.uid()) and o.status = 'APPROVED'
  );
$$;
--> statement-breakpoint
revoke all on function private.is_club_organizer(text) from public;
--> statement-breakpoint

-- Summaries now say which club and series a session belongs to.
create or replace function public.slot_summary_json(s public.workout_slots)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'title', s.title,
    'sportType', s.sport_type,
    'date', s.date,
    'startTime', left(s.start_time::text, 5),
    'endTime', left(s.end_time::text, 5),
    'distanceKm', s.distance_km,
    'targetPace', s.target_pace,
    'vibeTag', s.vibe_tag,
    'meetingPoint', jsonb_build_object(
      'name', s.meeting_point_name,
      'lat', extensions.st_y(s.location),
      'lng', extensions.st_x(s.location)
    ),
    'maxParticipants', s.max_participants,
    'status', s.status,
    'clubSlug', s.club_slug,
    'seriesId', s.series_id,
    'host', (
      select jsonb_build_object('id', p.id, 'name', p.name, 'avatarUrl', p.avatar_url)
        from public.profiles p
       where p.id = s.host_id
    ),
    'participantCount', public.slot_head_count(s.id),
    'participantPreview', case when public.is_slot_member(s.id) then coalesce((
      select jsonb_agg(
               jsonb_build_object('id', x.id, 'name', x.name, 'avatarUrl', x.avatar_url)
               order by x.joined_at
             )
        from (
          select p.id, p.name, p.avatar_url, sp.joined_at
            from public.slot_participants sp
            join public.profiles p on p.id = sp.user_id
           where sp.slot_id = s.id and sp.status = 'ACCEPTED' and sp.user_id <> s.host_id
           order by sp.joined_at
           limit 3
        ) x
    ), '[]'::jsonb) else '[]'::jsonb end
  );
$$;
--> statement-breakpoint

-- A series is posted in one call, so the per-workout limit (3 a minute) is skipped for it and
-- the series has its own, tighter one.
create or replace function public.rate_limit_workouts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('pacemates.series', true), '') = 'on' then
    return new;
  end if;
  perform private.hit_rate_limit('workout:minute', 3, interval '1 minute');
  perform private.hit_rate_limit('workout:day', 15, interval '1 day');
  return new;
end;
$$;
--> statement-breakpoint

-- Weekly series for an approved organizer: the same session every 7 days, 2 to 12 weeks.
create or replace function public.create_slot_series(p jsonb, p_club text, p_weeks integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_series uuid := gen_random_uuid();
  v_first date := (p ->> 'date')::date;
  v_start time := (p ->> 'startTime')::time;
  v_now timestamp := now() at time zone 'Europe/Vilnius';
  v_slot public.workout_slots;
  v_out jsonb := '[]'::jsonb;
  i integer;
begin
  if v_uid is null then
    raise exception 'Sign in to post a workout' using errcode = '42501';
  end if;
  if not private.is_club_organizer(p_club) then
    raise exception 'Only approved organizers can post a series' using errcode = '42501';
  end if;
  if p_weeks is null or p_weeks < 2 or p_weeks > 12 then
    raise exception 'A series has 2 to 12 weeks' using errcode = 'check_violation';
  end if;
  if v_first + v_start <= v_now then
    raise exception 'Start is in the past' using errcode = 'check_violation';
  end if;
  perform private.hit_rate_limit('series:day', 3, interval '1 day');

  perform set_config('pacemates.series', 'on', true);
  for i in 0 .. p_weeks - 1 loop
    insert into public.workout_slots (
      host_id, title, sport_type, date, start_time, end_time, distance_km, target_pace,
      vibe_tag, description, meeting_point_name, location, max_participants,
      club_slug, series_id
    ) values (
      v_uid,
      p ->> 'title',
      (p ->> 'sportType')::public.sport_type,
      v_first + (i * 7),
      v_start,
      (p ->> 'endTime')::time,
      (p ->> 'distanceKm')::double precision,
      p ->> 'targetPace',
      (p ->> 'vibeTag')::public.vibe_tag,
      nullif(p ->> 'description', ''),
      p #>> '{meetingPoint,name}',
      extensions.st_setsrid(
        extensions.st_makepoint(
          (p #>> '{meetingPoint,lng}')::double precision,
          (p #>> '{meetingPoint,lat}')::double precision
        ),
        4326
      ),
      (p ->> 'maxParticipants')::integer,
      p_club,
      v_series
    )
    returning * into v_slot;
    v_out := v_out || jsonb_build_array(public.slot_summary_json(v_slot));
  end loop;
  perform set_config('pacemates.series', 'off', true);
  return v_out;
end;
$$;
--> statement-breakpoint
revoke all on function public.create_slot_series(jsonb, text, integer) from public;
--> statement-breakpoint
grant execute on function public.create_slot_series(jsonb, text, integer) to authenticated;
--> statement-breakpoint

-- Cancels the series' sessions that haven't happened yet. Only the host.
create or replace function public.cancel_slot_series(p_series uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  update public.workout_slots s
     set status = 'CANCELLED'
   where s.series_id = p_series
     and s.host_id = (select auth.uid())
     and s.status in ('OPEN', 'FULL')
     and s.date + s.start_time > now() at time zone 'Europe/Vilnius';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
--> statement-breakpoint
revoke all on function public.cancel_slot_series(uuid) from public;
--> statement-breakpoint
grant execute on function public.cancel_slot_series(uuid) to authenticated;
