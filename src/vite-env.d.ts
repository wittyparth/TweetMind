/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_API_BASE_URL?: string
  readonly VITE_SUPABASE_EMAIL_REDIRECT_TO?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface TweetMindBuildEnv {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
  VITE_API_BASE_URL?: string
  VITE_SUPABASE_EMAIL_REDIRECT_TO?: string
}

declare const __TWEETMIND_ENV__: TweetMindBuildEnv | undefined