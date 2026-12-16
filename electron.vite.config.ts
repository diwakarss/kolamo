import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { pyodideAssets } from './scripts/pyodideAssets'

// mssql (native tedious) and PGLite (WASM + worker) must load from node_modules
// at runtime, so keep main deps external rather than bundling them.
export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { input: { index: resolve('src/main/index.ts') } } }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        // Sandboxed preloads MUST be CommonJS; repo is type:module -> emit .cjs.
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    resolve: { alias: { '@renderer': resolve('src/renderer/src') } },
    build: { rollupOptions: { input: { index: resolve('src/renderer/index.html') } } },
    // Web Workers (code instrument) are ES modules; Pyodide's runtime files are emitted into out/renderer/pyodide/.
    worker: { format: 'es' },
    plugins: [react(), pyodideAssets()]
  }
})
