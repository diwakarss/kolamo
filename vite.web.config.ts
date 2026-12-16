import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { pyodideAssets } from './scripts/pyodideAssets'

// Browser preview: serves the renderer in a normal browser with window.study / window.ssg provided by
// src/renderer/src/mock. The Electron CSP meta tag is stripped because Vite's dev server injects inline scripts.
const stripCsp = (): Plugin => ({
  name: 'strip-csp',
  transformIndexHtml: (html) => html.replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, '')
})

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react(), stripCsp(), pyodideAssets()],
  worker: { format: 'es' }, // code instrument workers are ES modules
  resolve: { alias: { '@renderer': resolve('src/renderer/src') } },
  define: { 'import.meta.env.VITE_WEB_PREVIEW': 'true' },
  server: { port: 5199, host: '127.0.0.1' },
  build: { outDir: resolve('out/web'), emptyOutDir: true, chunkSizeWarningLimit: 4000 }
})
