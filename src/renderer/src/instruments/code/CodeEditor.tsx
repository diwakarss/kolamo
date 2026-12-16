import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { indentWithTab } from '@codemirror/commands'
import { keymap } from '@codemirror/view'
import CodeMirror from '@uiw/react-codemirror'
import { useMemo, type KeyboardEvent } from 'react'
import type { CodeLanguage } from '../../../../shared/code'
import { useTheme } from '../../lib/theme'

export interface CodeEditorProps {
  value: string
  onChange?: (v: string) => void
  language: CodeLanguage
  readOnly?: boolean
  /** Ctrl/Cmd+Enter */
  onRun?: () => void
  /** Ctrl/Cmd+Shift+Enter */
  onSubmit?: () => void
  minHeight?: string
  maxHeight?: string
  label: string
  autoFocus?: boolean
}

/** CodeMirror editor for Python / JavaScript in the app's editor frame. Tab indents (Esc, then Tab, moves focus on). */
export function CodeEditor({ value, onChange, language, readOnly, onRun, onSubmit, minHeight = '180px', maxHeight, label, autoFocus }: CodeEditorProps): JSX.Element {
  const { dark } = useTheme()
  const extensions = useMemo(() => [language === 'python' ? python() : javascript(), keymap.of([indentWithTab])], [language])
  // Capture phase, so CodeMirror's own Mod-Enter (insert blank line) never sees it.
  const onKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>): void => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) onSubmit?.()
      else onRun?.()
    }
  }
  return (
    <div className={`editor-box in-code-editor${readOnly ? ' is-readonly' : ''}`} role="group" aria-label={label} onKeyDownCapture={onKeyDownCapture}>
      <CodeMirror
        value={value}
        onChange={onChange}
        extensions={extensions}
        theme={dark ? 'dark' : 'light'}
        minHeight={minHeight}
        maxHeight={maxHeight}
        readOnly={readOnly}
        editable={!readOnly}
        autoFocus={autoFocus}
        basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: false, tabSize: 4 }}
      />
    </div>
  )
}
