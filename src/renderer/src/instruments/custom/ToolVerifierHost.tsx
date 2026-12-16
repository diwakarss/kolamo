// Mounted once in the app shell. The main process asks (`study:verify-tool`) for a hidden live check while Pack Studio
// writes a custom tool; this answers: first an ack (so main knows a window is listening), then the result. Renders nothing.
import { useEffect } from 'react'
import { verifyToolDocument } from './verifyTool'

export function ToolVerifierHost(): null {
  useEffect(() => {
    let chain: Promise<void> = Promise.resolve()
    const off = window.study.onVerifyTool((req) => {
      void window.study.verifyToolResult({ id: req.id, ack: true }).catch(() => undefined)
      chain = chain.then(async () => {
        const result = await verifyToolDocument({ html: req.html, configs: req.configs, grading: req.grading, widths: req.widths })
        await window.study.verifyToolResult({ id: req.id, result }).catch(() => undefined)
      })
    })
    return off
  }, [])
  return null
}
