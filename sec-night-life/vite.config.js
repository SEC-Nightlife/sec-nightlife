import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const entryReach = new Map()

function reachedFromEntry(id, getModuleInfo, seen = new Set()) {
  if (entryReach.has(id)) return entryReach.get(id)
  if (seen.has(id)) return false
  seen.add(id)
  const info = getModuleInfo(id)
  if (!info) return false
  if (info.isEntry) {
    entryReach.set(id, true)
    return true
  }
  const reached = info.importers.some((importer) => reachedFromEntry(importer, getModuleInfo, seen))
  if (reached) entryReach.set(id, true)
  return reached
}

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error',
  // Relative base so Capacitor Android/iOS WebViews resolve assets reliably.
  base: './',
  plugins: [
    react(),
    {
      name: 'chrome-direct-import',
      apply: 'build',
      enforce: 'post',
      generateBundle(_options, bundle) {
        // Chrome never settles import() of a page chunk when that call sits in
        // the app bundle. A string literal is a page chunk. Hand it to
        // __secImport, which loads it from a fresh script in Chrome.
        const wrapped = /\b[A-Za-z_$][\w$]*\(\(\)=>import\((["'][^"']+["'])\),__VITE_PRELOAD__(?:,import\.meta\.url)?\)/g
        let replaced = 0
        for (const item of Object.values(bundle)) {
          if (item.type !== 'chunk' || typeof item.code !== 'string') continue
          const next = item.code.replace(wrapped, '__secImport($1, import.meta.url)')
          if (next !== item.code) {
            replaced += 1
            item.code = next
          }
        }
        if (!replaced) {
          throw new Error('chrome-direct-import did not find any wrapped imports')
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  build: {
    // Chrome leaves a lazy route on the loading spinner when Vite injects
    // modulepreload links for that route's chunks. Direct imports finish.
    modulePreload: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id, { getModuleInfo }) {
          const norm = id.replace(/\\/g, '/');
          // Chrome never settles import() when the imported page also imports
          // the chunk that started it. The route map lives in "boot", which
          // page chunks do not import. Shared modules stay in "app".
          if (!norm.includes('node_modules') && norm.includes('/src/') && !norm.endsWith('/src/main.jsx')) {
            if (
              norm.endsWith('/pages.config.js') ||
              norm.endsWith('/App.jsx') ||
              norm.endsWith('/Layout.jsx') ||
              norm.endsWith('/pages/Home.jsx') ||
              norm.endsWith('/pages/Login.jsx') ||
              norm.endsWith('/pages/Register.jsx') ||
              norm.endsWith('/components/legal/GuestAgeGate.jsx') ||
              norm.endsWith('/components/legal/CookieNoticeBanner.jsx') ||
              norm.endsWith('/lib/NavigationTracker.jsx')
            ) {
              return 'boot';
            }
            if (reachedFromEntry(id, getModuleInfo)) return 'app';
          }
          if (!norm.includes('node_modules')) return;
          // Do not split recharts/d3 — separate chunk causes TDZ crash on production load.
          if (id.includes('@radix-ui')) return 'radix';
          if (id.includes('framer-motion')) return 'motion';
          if (id.includes('@tanstack/react-query')) return 'query';
          if (
            id.includes('react-router') ||
            id.includes('react-dom') ||
            /node_modules[/\\]react[/\\]/.test(id)
          ) {
            return 'react';
          }
        },
      },
    },
  },
  optimizeDeps: {
    // The Capacitor copy under android/ and ios/ is a built site, not source.
    entries: ['index.html'],
  },
  server: {
    watch: {
      ignored: ['**/android/**', '**/ios/**', '**/dist/**'],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true
      }
    }
  }
});
