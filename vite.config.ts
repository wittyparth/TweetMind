import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { copyFileSync, cpSync, existsSync, mkdirSync } from 'fs'

// Inline plugin: copies manifest.json (and icons/ if present) into dist/
function copyExtensionFiles() {
  return {
    name: 'copy-extension-files',
    closeBundle() {
      // Copy manifest.json
      if (existsSync('manifest.json')) {
        copyFileSync('manifest.json', 'dist/manifest.json')
        console.log('✓ Copied manifest.json → dist/')
      }
      // Copy icons/ directory if it exists
      if (existsSync('icons')) {
        if (!existsSync('dist/icons')) mkdirSync('dist/icons', { recursive: true })
        cpSync('icons', 'dist/icons', { recursive: true })
        console.log('✓ Copied icons/ → dist/icons/')
      }
      // Copy content.css if present
      if (existsSync('src/styles/content.css')) {
        copyFileSync('src/styles/content.css', 'dist/content.css')
        console.log('✓ Copied content.css → dist/')
      }
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const extensionEnv = {
    VITE_SUPABASE_URL: env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
    VITE_API_BASE_URL: env.VITE_API_BASE_URL || process.env.VITE_API_BASE_URL || '',
    VITE_SUPABASE_EMAIL_REDIRECT_TO:
      env.VITE_SUPABASE_EMAIL_REDIRECT_TO || process.env.VITE_SUPABASE_EMAIL_REDIRECT_TO || '',
  }

  return {
    plugins: [react(), copyExtensionFiles()],
    define: {
      __TWEETMIND_ENV__: JSON.stringify(extensionEnv),
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          sidepanel: resolve(__dirname, 'sidepanel.html'),
          onboarding: resolve(__dirname, 'onboarding.html'),
        },
        output: {
          entryFileNames: '[name]/[name].js',
          chunkFileNames: 'chunks/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
  }
})

