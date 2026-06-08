import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: 'TweetMind',
  description: 'AI-powered writing assistant for X.',
  version: '0.1.0',
  permissions: ['storage', 'tabs', 'scripting', 'activeTab', 'sidePanel'],
  host_permissions: ['https://x.com/*', 'https://twitter.com/*', 'http://localhost:8000/*'],
  action: {
    default_title: 'Open TweetMind',
  },
  side_panel: {
    default_path: 'src/popup/index.html',
  },
  background: {
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'",
  },
  content_scripts: [
    {
      matches: ['https://x.com/*', 'https://twitter.com/*'],
      js: ['src/content/index.ts'],
      run_at: 'document_idle',
    },
  ],
  web_accessible_resources: [
    {
      resources: ['src/styles/*'],
      matches: ['https://x.com/*', 'https://twitter.com/*'],
    },
  ],
})
