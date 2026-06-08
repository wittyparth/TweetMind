-- TweetMind Supabase schema
-- Run this in the Supabase SQL editor (or via migration tooling) before using key vault/profile persistence.

begin;

-- Keep updated_at fresh on every UPDATE.
create or replace function public.set_current_timestamp_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- Provider API keys stored encrypted by backend service.
create table if not exists public.user_provider_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  encrypted_api_key text not null,
  key_last4 text not null,
  is_active boolean not null default true,
  revoked_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  constraint user_provider_keys_pkey primary key (user_id, provider),
  constraint user_provider_keys_provider_check
    check (provider in ('openai', 'anthropic', 'gemini', 'groq', 'openrouter')),
  constraint user_provider_keys_key_last4_check
    check (char_length(key_last4) between 1 and 4)
);

-- Voice profile derived from tweet analysis.
create table if not exists public.voice_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profile_json jsonb not null,
  source_tweet_count integer not null default 0 check (source_tweet_count >= 0),
  version integer not null default 1,
  updated_at timestamptz not null default timezone('utc', now())
);

-- Unified history for tweet/reply/quote generations and profile analyses.
create table if not exists public.generation_history (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null,
  variants_json jsonb not null default '[]'::jsonb,
  original_tweet text,
  prompt text,
  tone text,
  profile_json jsonb,
  source_tweet_count integer check (source_tweet_count is null or source_tweet_count >= 0),
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint generation_history_item_type_check
    check (item_type in ('tweet', 'reply', 'quote', 'analysis'))
);

create index if not exists idx_user_provider_keys_user_active
  on public.user_provider_keys (user_id, provider)
  where is_active = true;

create index if not exists idx_voice_profiles_updated_at
  on public.voice_profiles (updated_at desc);

create index if not exists idx_generation_history_user_created
  on public.generation_history (user_id, created_at desc);

-- Trigger for updated_at maintenance.
drop trigger if exists trg_user_provider_keys_updated_at on public.user_provider_keys;
create trigger trg_user_provider_keys_updated_at
before update on public.user_provider_keys
for each row
execute function public.set_current_timestamp_updated_at();

drop trigger if exists trg_voice_profiles_updated_at on public.voice_profiles;
create trigger trg_voice_profiles_updated_at
before update on public.voice_profiles
for each row
execute function public.set_current_timestamp_updated_at();

drop trigger if exists trg_generation_history_updated_at on public.generation_history;
create trigger trg_generation_history_updated_at
before update on public.generation_history
for each row
execute function public.set_current_timestamp_updated_at();

-- RLS: keep user-level protection in place for direct access paths.
alter table public.user_provider_keys enable row level security;
alter table public.voice_profiles enable row level security;
alter table public.generation_history enable row level security;

-- user_provider_keys policies
drop policy if exists "Users can select own provider keys" on public.user_provider_keys;
create policy "Users can select own provider keys"
  on public.user_provider_keys
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own provider keys" on public.user_provider_keys;
create policy "Users can insert own provider keys"
  on public.user_provider_keys
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own provider keys" on public.user_provider_keys;
create policy "Users can update own provider keys"
  on public.user_provider_keys
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own provider keys" on public.user_provider_keys;
create policy "Users can delete own provider keys"
  on public.user_provider_keys
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- voice_profiles policies
drop policy if exists "Users can select own voice profile" on public.voice_profiles;
create policy "Users can select own voice profile"
  on public.voice_profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own voice profile" on public.voice_profiles;
create policy "Users can insert own voice profile"
  on public.voice_profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own voice profile" on public.voice_profiles;
create policy "Users can update own voice profile"
  on public.voice_profiles
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own voice profile" on public.voice_profiles;
create policy "Users can delete own voice profile"
  on public.voice_profiles
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- generation_history policies
drop policy if exists "Users can select own generation history" on public.generation_history;
create policy "Users can select own generation history"
  on public.generation_history
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own generation history" on public.generation_history;
create policy "Users can insert own generation history"
  on public.generation_history
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own generation history" on public.generation_history;
create policy "Users can update own generation history"
  on public.generation_history
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own generation history" on public.generation_history;
create policy "Users can delete own generation history"
  on public.generation_history
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

commit;
