-- Why: at midnight Eastern the live day freezes, the day scheduled for the new
-- date opens, and old days are deleted so the database only holds today and
-- the newest finished day (spec: Daily rollover). The server calls this on
-- the first request after midnight; it does nothing when nothing is due, so
-- it is safe to call often and from two requests at once.

begin;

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
    set status = 'frozen', frozen_at = now()
    where status = 'live'
      and date < today;

  -- A day opens only once its starter drawing is in, and never while another
  -- day (a test game on a later date) is still live.
  update public.days as day
    set status = 'live', opened_at = now()
    where day.date = today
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

  -- Keep the newest finished days for browsing. Everything else in the past
  -- goes, including scheduled days that never opened; drawings, guesses and
  -- assignments cascade with their day.
  delete from public.days as old
    where old.date < today
      and old.id not in (
        select kept.id
          from public.days as kept
          where kept.date < today
            and kept.status = 'frozen'
          order by kept.date desc
          limit kept_past_days
      );
end;
$$;

-- Only the server, with the secret key, calls this.
revoke execute on function public.roll_over_days(date, integer)
  from public, anon, authenticated;

commit;
