import { forwardRef, useImperativeHandle, useMemo, useRef, type KeyboardEvent } from 'react'
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { sql, MSSQL, PostgreSQL } from '@codemirror/lang-sql'
import type { Dialect } from '../../../shared/ipc'
import { COMPLETION_SCHEMA } from '../lib/schema'
import { useTheme } from '../lib/theme'

export interface QueryEditorHandle {
  /** The current selection if there is one, otherwise the whole text. */
  runnable: () => string
}

// CodeMirror SQL editor. Ctrl/Cmd+Enter runs the selection (or everything);
// completion knows the practice tables and columns. Tab is not trapped, so the
// editor never blocks keyboard navigation.
export const QueryEditor = forwardRef<
  QueryEditorHandle,
  {
    value: string
    onChange: (v: string) => void
    onRun: (sql: string) => void
    dialect: Dialect
    minHeight?: string
    maxHeight?: string
    label?: string
    placeholder?: string
  }
>(function QueryEditor(props, handle) {
  const { value, onChange, onRun, dialect, minHeight = '150px', maxHeight, label = 'SQL editor', placeholder } = props
  const ref = useRef<ReactCodeMirrorRef>(null)
  const { dark } = useTheme()

  const extensions = useMemo(
    () => [
      sql({
        dialect: dialect === 'mssql' ? MSSQL : PostgreSQL,
        schema: COMPLETION_SCHEMA,
        upperCaseKeywords: true
      })
    ],
    [dialect]
  )

  const runnable = (): string => {
    const view = ref.current?.view
    if (view) {
      const { from, to } = view.state.selection.main
      if (from !== to) return view.state.sliceDoc(from, to)
    }
    return value
  }
  useImperativeHandle(handle, () => ({ runnable }))

  // Capture phase so CodeMirror's own Mod-Enter (insert blank line) never sees it.
  const onKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>): void => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      onRun(runnable())
    }
  }

  return (
    <div className="editor-box" role="group" aria-label={label} onKeyDownCapture={onKeyDownCapture}>
      <CodeMirror
        ref={ref}
        value={value}
        onChange={onChange}
        extensions={extensions}
        theme={dark ? 'dark' : 'light'}
        minHeight={minHeight}
        maxHeight={maxHeight}
        placeholder={placeholder}
        basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: false }}
      />
    </div>
  )
})
