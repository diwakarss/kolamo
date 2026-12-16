import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'

export interface TreeNode<T = unknown> {
  id: string
  label: string
  /** Your payload (e.g. OutlineModule / OutlineLesson). Never touched by the Tree. */
  data?: T
  /** Extra read-only content on the right of the row, e.g. "4 items". Overridden by renderMeta. */
  meta?: ReactNode
  /** Defined (even empty) = the node can hold children; undefined = leaf. */
  children?: TreeNode<T>[]
}

export interface TreeProps<T = unknown> {
  nodes: TreeNode<T>[]
  /** Called with the whole new tree after any rename / reorder / add / delete. */
  onChange: (nodes: TreeNode<T>[]) => void
  selectedId?: string | null
  onSelect?: (id: string, node: TreeNode<T>) => void
  canRename?: boolean
  canReorder?: boolean
  canAdd?: boolean
  canDelete?: boolean
  /** Builds a new node. parent is null for top-level. Required for the add buttons to appear. */
  createNode?: (parent: TreeNode<T> | null, depth: number) => TreeNode<T>
  /** Text of the add button per level, e.g. depth 0 -> "Add module", depth 1 -> "Add lesson". */
  addLabel?: (parent: TreeNode<T> | null, depth: number) => string
  renderMeta?: (node: TreeNode<T>, depth: number) => ReactNode
  emptyLabel?: string
}

type Path = number[]

function mapAt<T>(nodes: TreeNode<T>[], parentPath: Path, fn: (list: TreeNode<T>[]) => TreeNode<T>[]): TreeNode<T>[] {
  if (parentPath.length === 0) return fn(nodes)
  const [head, ...rest] = parentPath
  return nodes.map((n, i) => (i === head ? { ...n, children: mapAt(n.children ?? [], rest, fn) } : n))
}

export function Tree<T = unknown>(props: TreeProps<T>): JSX.Element {
  const { nodes, onChange, canRename = true, canReorder = true, canAdd = true, canDelete = true, emptyLabel = 'Nothing here yet.' } = props
  const [editing, setEditing] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const update = (parentPath: Path, fn: (list: TreeNode<T>[]) => TreeNode<T>[]): void => onChange(mapAt(nodes, parentPath, fn))
  const toggle = (id: string): void =>
    setCollapsed((s) => {
      const n = new Set(s)
      if (!n.delete(id)) n.add(id)
      return n
    })

  const renderList = (list: TreeNode<T>[], parent: TreeNode<T> | null, parentPath: Path, depth: number): JSX.Element => (
    <ul className={cx('ui-tree-list', depth > 0 && 'is-nested')} role={depth === 0 ? 'tree' : 'group'}>
      {list.map((n, i) => {
        const path = [...parentPath, i]
        const isOpen = !collapsed.has(n.id)
        const hasKids = n.children !== undefined
        return (
          <li key={n.id} role="treeitem" aria-expanded={hasKids ? isOpen : undefined} aria-selected={props.selectedId === n.id}>
            <div className={cx('ui-tree-row', props.selectedId === n.id && 'is-selected', depth === 0 && 'is-top')}>
              <button type="button" className="ui-tree-caret" tabIndex={hasKids ? 0 : -1} aria-label={isOpen ? 'Collapse' : 'Expand'} onClick={() => hasKids && toggle(n.id)} style={{ visibility: hasKids ? 'visible' : 'hidden' }}>
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
              {editing === n.id ? (
                <RenameInput
                  value={n.label}
                  onCommit={(v) => {
                    setEditing(null)
                    if (v.trim() && v !== n.label) update(parentPath, (l) => l.map((x, j) => (j === i ? { ...x, label: v.trim() } : x)))
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <button type="button" className="ui-tree-label" onClick={() => props.onSelect?.(n.id, n)} onDoubleClick={() => canRename && setEditing(n.id)}>
                  {n.label}
                </button>
              )}
              <span className="ui-tree-meta">{props.renderMeta ? props.renderMeta(n, depth) : n.meta}</span>
              <span className="ui-tree-actions">
                {canRename && editing !== n.id && (
                  <button type="button" aria-label="Rename" title="Rename" onClick={() => setEditing(n.id)}>
                    <Pencil size={13} />
                  </button>
                )}
                {canReorder && (
                  <>
                    <button type="button" aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => update(parentPath, (l) => swap(l, i, i - 1))}>
                      <ArrowUp size={13} />
                    </button>
                    <button type="button" aria-label="Move down" title="Move down" disabled={i === list.length - 1} onClick={() => update(parentPath, (l) => swap(l, i, i + 1))}>
                      <ArrowDown size={13} />
                    </button>
                  </>
                )}
                {canDelete && (
                  <button type="button" className="is-danger" aria-label="Delete" title="Delete" onClick={() => update(parentPath, (l) => l.filter((_, j) => j !== i))}>
                    <Trash2 size={13} />
                  </button>
                )}
              </span>
            </div>
            {hasKids && isOpen && renderList(n.children ?? [], n, path, depth + 1)}
          </li>
        )
      })}
      {canAdd && props.createNode && (parent === null || parent.children !== undefined) && (
        <li className="ui-tree-add" style={{ paddingLeft: depth === 0 ? 0 : 0 }}>
          <button
            type="button"
            onClick={() => {
              const node = props.createNode!(parent, depth)
              update(parentPath, (l) => [...l, node])
              setEditing(node.id)
            }}
          >
            <Plus size={13} /> {props.addLabel ? props.addLabel(parent, depth) : 'Add'}
          </button>
        </li>
      )}
    </ul>
  )

  return <div className="ui-tree">{nodes.length === 0 && !(canAdd && props.createNode) ? <div className="ui-tree-empty">{emptyLabel}</div> : renderList(nodes, null, [], 0)}</div>
}

function swap<T>(l: T[], a: number, b: number): T[] {
  const n = [...l]
  ;[n[a], n[b]] = [n[b], n[a]]
  return n
}

function RenameInput({ value, onCommit, onCancel }: { value: string; onCommit: (v: string) => void; onCancel: () => void }): JSX.Element {
  const [v, setV] = useState(value)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  return (
    <input
      ref={ref}
      className="ui-tree-input"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onCommit(v)
        if (e.key === 'Escape') onCancel()
      }}
    />
  )
}
