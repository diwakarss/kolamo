import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { copyText } from '../lib/format'
import { cx } from './cx'

export interface CodeBlockProps {
  code: string
  /** Shown as a small label (sql, python, log ...). */
  language?: string
  /** Optional caption on the header line (file name, "stderr" ...). */
  title?: string
  /** Max height in px before it scrolls. */
  maxHeight?: number
  /** Wrap long lines instead of scrolling horizontally (good for logs). */
  wrap?: boolean
  copyable?: boolean
  className?: string
}

export function CodeBlock({ code, language, title, maxHeight, wrap, copyable = true, className }: CodeBlockProps): JSX.Element {
  const [copied, setCopied] = useState(false)
  const label = title ?? language
  return (
    <div className={cx('ui-code', className)}>
      {(label || copyable) && (
        <div className="ui-code-head">
          <span className="ui-code-lang">{label}</span>
          {copyable && (
            <button
              type="button"
              className="ui-code-copy"
              onClick={() => {
                void copyText(code).then((ok) => {
                  if (ok) {
                    setCopied(true)
                    window.setTimeout(() => setCopied(false), 1400)
                  }
                })
              }}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
      )}
      <pre className={cx('ui-code-pre', wrap && 'is-wrap')} style={maxHeight ? { maxHeight } : undefined} tabIndex={0}>
        <code>{code.replace(/\n$/, '')}</code>
      </pre>
    </div>
  )
}
