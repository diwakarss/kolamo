// Vite plugin: ships the Pyodide runtime (Python in WebAssembly) as static assets of the app's own origin, so the code
// instrument runs Python fully offline in BOTH the Electron build (out/renderer/pyodide/) and the browser preview.
//   dev server: /pyodide/<file> is served straight from node_modules/pyodide
//   build:      the same files are emitted into <outDir>/pyodide/
// Only what the runtime needs to start is copied (about 13 MB, mostly the .wasm); no package wheels, no micropip.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'

export const PYODIDE_FILES = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'] as const

const TYPES: Record<string, string> = { '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.zip': 'application/zip' }

export function pyodideDir(): string {
  return dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))
}

export function pyodideAssets(): Plugin {
  const dir = pyodideDir()
  return {
    name: 'payirchi-pyodide-assets',
    configureServer(server) {
      server.middlewares.use('/pyodide/', (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '')
        if (!(PYODIDE_FILES as readonly string[]).includes(name)) return next()
        const file = join(dir, name)
        if (!existsSync(file)) return next()
        res.setHeader('Content-Type', TYPES[name.slice(name.lastIndexOf('.'))] ?? 'application/octet-stream')
        res.setHeader('Content-Length', String(statSync(file).size))
        createReadStream(file).pipe(res)
      })
    },
    generateBundle() {
      for (const name of PYODIDE_FILES) this.emitFile({ type: 'asset', fileName: `pyodide/${name}`, source: readFileSync(join(dir, name)) })
    }
  }
}
