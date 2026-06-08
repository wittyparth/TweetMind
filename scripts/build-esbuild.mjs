import esbuild from 'esbuild'
import { loadEnv } from 'vite'

const env = loadEnv(process.env.NODE_ENV || 'production', process.cwd(), '')
const sharedEnv = {
  VITE_SUPABASE_URL: env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
  VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
  VITE_API_BASE_URL: env.VITE_API_BASE_URL || process.env.VITE_API_BASE_URL || '',
  VITE_SUPABASE_EMAIL_REDIRECT_TO:
    env.VITE_SUPABASE_EMAIL_REDIRECT_TO || process.env.VITE_SUPABASE_EMAIL_REDIRECT_TO || '',
}

const define = {
  'process.env.NODE_ENV': '"production"',
  __TWEETMIND_ENV__: JSON.stringify(sharedEnv),
}

await esbuild.build({
  entryPoints: ['src/content/index.tsx'],
  bundle: true,
  outfile: 'dist/content.js',
  format: 'iife',
  define,
})

await esbuild.build({
  entryPoints: ['src/background/service-worker.ts'],
  bundle: true,
  outfile: 'dist/background.js',
  format: 'iife',
  define,
})
