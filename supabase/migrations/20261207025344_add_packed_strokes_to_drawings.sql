-- Why: drawings were stored as v1 jsonb, about 18 KB for a typical drawing.
-- New drawings are thinned, delta-encoded and gzipped by the server into
-- strokes_packed (bytea, about 4 KB). Additive: old rows keep their jsonb, and
-- each row has exactly one of the two. The rollover deletes old days, so the
-- jsonb column can be dropped in a later migration (spec: Drawing system).

begin;

alter table public.drawings
  add column if not exists strokes_packed bytea;

alter table public.drawings
  alter column strokes drop not null;

-- The v1 check, now allowing rows that use strokes_packed instead.
alter table public.drawings
  drop constraint if exists drawings_strokes_check;
alter table public.drawings
  add constraint drawings_strokes_check check (
    strokes is null
    or case
      when jsonb_typeof(strokes) = 'object'
        and strokes ->> 'v' = '1'
        and jsonb_typeof(strokes -> 'strokes') = 'array'
      then jsonb_array_length(strokes -> 'strokes') > 0
      else false
    end
  );

alter table public.drawings
  drop constraint if exists drawings_strokes_packed_check;
alter table public.drawings
  add constraint drawings_strokes_packed_check
  check (octet_length(strokes_packed) > 0);

alter table public.drawings
  drop constraint if exists drawings_one_strokes_format_check;
alter table public.drawings
  add constraint drawings_one_strokes_format_check
  check (num_nonnulls(strokes, strokes_packed) = 1);

commit;
