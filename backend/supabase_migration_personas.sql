-- ============================================================
-- TweetMind Migration: Add user_personas table
-- Run this in Supabase SQL Editor AFTER the base schema has been applied.
-- The voice_profiles table already uses JSONB so profile schema changes
-- are automatically backward-compatible — NO migration needed for that table.
-- ============================================================

begin;

-- Personas: user-saved writing voices (both extracted from tweets and community presets)
create table if not exists public.user_personas (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  description   text not null default '',
  avatar_emoji  text not null default '🎭' check (char_length(avatar_emoji) between 1 and 10),
  source_type   text not null default 'manual'
                  check (source_type in ('extracted', 'manual', 'community')),
  -- Full VoiceProfile stored as JSONB — all 3-pass fields including
  -- personality, hook_patterns, verbatim_hooks, vocabulary_register, etc.
  profile_json  jsonb not null default '{}'::jsonb,
  tags          text[] not null default '{}',
  is_default    boolean not null default false,
  created_at    timestamptz not null default timezone('utc', now()),
  updated_at    timestamptz not null default timezone('utc', now())
);

-- Only one default persona per user
create unique index if not exists idx_user_personas_default
  on public.user_personas (user_id)
  where (is_default = true);

-- Fast lookup by user
create index if not exists idx_user_personas_user_created
  on public.user_personas (user_id, created_at desc);

-- GIN index for efficient tag filtering
create index if not exists idx_user_personas_tags
  on public.user_personas using gin (tags);

-- Auto-update updated_at
drop trigger if exists trg_user_personas_updated_at on public.user_personas;
create trigger trg_user_personas_updated_at
before update on public.user_personas
for each row
execute function public.set_current_timestamp_updated_at();

-- RLS
alter table public.user_personas enable row level security;

drop policy if exists "Users can select own personas" on public.user_personas;
create policy "Users can select own personas"
  on public.user_personas for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own personas" on public.user_personas;
create policy "Users can insert own personas"
  on public.user_personas for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own personas" on public.user_personas;
create policy "Users can update own personas"
  on public.user_personas for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own personas" on public.user_personas;
create policy "Users can delete own personas"
  on public.user_personas for delete to authenticated
  using ((select auth.uid()) = user_id);

commit;

-- ============================================================
-- NOTE: voice_profiles table does NOT need migration.
-- profile_json is already JSONB — the new fields (personality,
-- hook_patterns, verbatim_hooks, etc.) are stored seamlessly.
-- Old profiles without these fields will normalise to empty
-- defaults via the frontend normalizeVoiceProfile() function.
-- ============================================================
