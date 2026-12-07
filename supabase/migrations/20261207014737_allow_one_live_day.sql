-- Why: exactly one game is played at a time (spec: Daily rollover). The app
-- already freezes the live day before opening another; this makes a race
-- between the midnight rollover and an admin publishing fail instead of
-- leaving two live days.

begin;

create unique index if not exists days_one_live_key
  on public.days ((true))
  where status = 'live';

commit;
