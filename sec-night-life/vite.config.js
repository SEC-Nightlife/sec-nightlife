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
  plugins: [react()],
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
          // Shared modules live outside the entry. A lazy page imports them
          // back, and Chrome never finishes that loop when the page is opened
          // directly. Only modules the entry already loads statically move,
          // so the first download stays the same size.
          if (!norm.includes('node_modules') && norm.includes('/src/') && !norm.endsWith('/src/main.jsx')) {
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
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true
      }
    }
  }
});
