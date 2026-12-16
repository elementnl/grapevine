-- Why: a date can now hold several games, and admins pick which one players
-- get (spec: Admin, Daily rollover). A game (a row of days) is identified by
-- its id rather than its date, and each date has at most one picked game: the
-- one that opens at that date's midnight, or is live today.
--
-- Nothing is lost: the date stays, indexed but no longer unique. Existing
-- games are one per date, so each unfinished one becomes its date's pick.

begin;

-- The primary key moves from date to the id every tree row already uses.
do $$
begin
  if exists (
    select 1
      from pg_constraint
      where conrelid = 'public.days'::regclass
        and conname = 'days_pkey'
        and pg_get_constraintdef(oid) = 'PRIMARY KEY (date)'
  ) then
    alter table public.days drop constraint days_pkey;
    alter table public.days
      add constraint days_pkey primary key using index days_id_key;
  end if;
end;
$$;

create index if not exists days_date_idx on public.days (date);

do $$
begin
  if not exists (
    select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'days'
        and column_name = 'picked'
  ) then
    alter table public.days
      add column picked boolean not null default false;
    update public.days set picked = true where status <> 'frozen';
  end if;
end;
$$;

create unique index if not exists days_one_picked_per_date_key
  on public.days (date)
  where picked;

alter table public.days
  drop constraint if exists days_live_is_picked_check;
alter table public.days
  add constraint days_live_is_picked_check
  check (status <> 'live' or picked);

-- Tree rows used to find their day by date when day_id was missing. A date is
-- no longer one game, so day_id is now required; the app always sends it.
create or replace function public.sync_drawing_day_id()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  resolved_date date;
begin
  if new.day_id is null then
    raise exception 'a drawing needs a day_id'
      using errcode = 'not_null_violation';
  end if;

  select days.date
    into resolved_date
    from public.days as days
    where days.id = new.day_id;

  if not found then
    raise exception 'the drawing day does not exist'
      using errcode = 'foreign_key_violation';
  end if;

  if new.day is not null and new.day is distinct from resolved_date then
    raise exception 'drawing day and day_id do not match'
      using errcode = 'check_violation';
  end if;

  new.day := resolved_date;
  return new;
end;
$$;

create or replace function public.sync_guess_day_id()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  resolved_date date;
begin
  if new.day_id is null then
    raise exception 'a guess needs a day_id'
      using errcode = 'not_null_violation';
  end if;

  select days.date
    into resolved_date
    from public.days as days
    where days.id = new.day_id;

  if not found then
    raise exception 'the guess day does not exist'
      using errcode = 'foreign_key_violation';
  end if;

  if new.day is not null and new.day is distinct from resolved_date then
    raise exception 'guess day and day_id do not match'
      using errcode = 'check_violation';
  end if;

  new.day := resolved_date;
  return new;
end;
$$;

-- A date from today on with no pick gets its first-made unfinished game. A
-- date that already has an ended game is left alone: an admin ended today's
-- game on purpose, so another one doesn't open by itself.
create or replace function public.pick_default_games(today date)
returns void
language sql
set search_path = ''
as $$
  update public.days
    set picked = true
    where id in (
      select distinct on (candidate.date) candidate.id
        from public.days as candidate
        where candidate.date >= today
          and candidate.status = 'scheduled'
          and not exists (
            select 1
              from public.days as other
              where other.date = candidate.date
                and (other.picked or other.status = 'frozen')
          )
        order by candidate.date, candidate.created_at, candidate.id
    );
$$;

-- Picks a game for its date. For today that makes it live at once, and the
-- game that was live is paused: back to waiting, its turns kept.
create or replace function public.pick_game(game_id uuid, today date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  game public.days;
begin
  -- The same lock as the rollover, so a pick can't race midnight.
  perform pg_advisory_xact_lock(hashtext('public.roll_over_days'));

  select * into game from public.days where id = game_id for update;
  if not found then
    raise exception 'That game no longer exists.';
  end if;
  if game.status = 'frozen' then
    raise exception 'That game has ended, so it can''t be picked.';
  end if;
  if game.date < today then
    raise exception 'That game''s date has passed.';
  end if;
  if game.status = 'live' then
    return;
  end if;

  if game.date = today then
    -- A game still live from an earlier date is one the rollover hasn't
    -- reached yet. End it the way the rollover would; pausing it would leave
    -- an unfinished past game, which the next rollover deletes.
    update public.days
      set status = 'frozen', frozen_at = now(), picked = false
      where status = 'live'
        and date < today;
    update public.days
      set status = 'scheduled'
      where status = 'live'
        and date = today;
  end if;

  update public.days
    set picked = false
    where date = game.date
      and picked
      and id <> game_id;

  if game.date = today then
    update public.days
      set picked = true,
        status = 'live',
        opened_at = coalesce(opened_at, now())
      where id = game_id;
  else
    update public.days set picked = true where id = game_id;
  end if;
end;
$$;

-- The rollover, now opening the date's picked game.
create or replace function public.roll_over_days(
  today date,
  kept_past_days integer
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- Two requests arriving together after midnight take turns.
  perform pg_advisory_xact_lock(hashtext('public.roll_over_days'));

  update public.days
    set status = 'frozen', frozen_at = now(), picked = false
    where status = 'live'
      and date < today;

  perform public.pick_default_games(today);

  -- The picked game opens once its starter drawing is in, and never while
  -- another game is live.
  update public.days as day
    set status = 'live', opened_at = coalesce(day.opened_at, now())
    where day.date = today
      and day.picked
      and day.status = 'scheduled'
      and exists (
        select 1
          from public.drawings as starter
          where starter.day_id = day.id
            and starter.parent_guess_id is null
            and starter.status = 'visible'
      )
      and not exists (
        select 1 from public.days as live where live.status = 'live'
      );

  -- Keep the newest finished games for browsing: the ones live at the last
  -- midnights. Everything else in the past goes, including games that never
  -- opened or were paused; drawings, guesses and assignments cascade.
  delete from public.days as old
    where old.date < today
      and old.id not in (
        select kept.id
          from public.days as kept
          where kept.date < today
            and kept.status = 'frozen'
          order by kept.date desc, kept.frozen_at desc nulls last
          limit kept_past_days
      );
end;
$$;

-- Only the server, with the secret key, calls these.
revoke execute on function public.pick_default_games(date)
  from public, anon, authenticated;
revoke execute on function public.pick_game(uuid, date)
  from public, anon, authenticated;
revoke execute on function public.roll_over_days(date, integer)
  from public, anon, authenticated;

commit;
