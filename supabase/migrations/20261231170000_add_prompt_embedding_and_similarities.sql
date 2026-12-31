-- Why: a finished tree shows whether any branch got back to the secret prompt,
-- and how far each one drifted (spec: Guess clustering, "Did anyone get it?").
-- Guesses already have embeddings; this keeps the prompt's next to them, so a
-- day costs one embeddings call however often its tree is opened. Nullable: it
-- is filled in the first time a finished tree is viewed.

begin;

alter table public.days
  add column if not exists prompt_embedding extensions.vector(512);

-- An edited prompt needs a new embedding.
create or replace function public.clear_prompt_embedding()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.initial_prompt is distinct from old.initial_prompt then
    new.prompt_embedding := null;
  end if;
  return new;
end;
$$;

drop trigger if exists days_clear_prompt_embedding on public.days;
create trigger days_clear_prompt_embedding
  before update of initial_prompt on public.days
  for each row execute function public.clear_prompt_embedding();

-- How close each guess cluster is to the day's prompt, as {"head id": cosine
-- similarity}. A cluster is as close as its closest guess. One jsonb value
-- rather than rows, so the API's row limit can't cut a big day short. Null
-- when the prompt has no embedding yet.
create or replace function public.prompt_similarities(target_day_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when day.prompt_embedding is null then null
    else (
      select coalesce(jsonb_object_agg(cluster.head_id, cluster.similarity), '{}')
        from (
          select
            coalesce(guess.cluster_id, guess.id) as head_id,
            max(
              1 - (guess.embedding operator(extensions.<=>) day.prompt_embedding)
            ) as similarity
          from public.guesses as guess
          where guess.day_id = day.id
            and guess.embedding is not null
          group by 1
        ) as cluster
    )
  end
  from public.days as day
  where day.id = target_day_id;
$$;

-- Only the server, with the secret key, calls this.
revoke execute on function public.prompt_similarities(uuid)
  from public, anon, authenticated;

commit;
