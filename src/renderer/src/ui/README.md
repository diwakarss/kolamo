# UI kit (`src/renderer/src/ui`)

Import everything from the barrel: `import { Button, Card, useToast } from '../../ui'` (path relative to your file).
The barrel also loads `tokens.css` and `ui.css`. Browser preview of every component: `npm run dev:web`, open `#/_kit`.
All colours, spacing and radii are CSS variables from `tokens.css` (light and dark via `:root[data-theme]`): use `var(--surface)`, `var(--text)`, `var(--muted)`, `var(--accent)` (text and lines), `var(--accent-fill)` with `var(--on-accent)` (filled controls), `var(--border)`, `var(--ok|warn|danger|info)`, spacing `--s-1..--s-9` (4px base), radii `--r-sm|md|lg|xl`, `--font-ui|mono` (one typeface throughout; mono is for code only). A pack page sets `--pack-accent` on its wrapper (PackLayout does it): use `var(--pack-accent)` for pack-coloured bits.
Never use the legacy classes (`.card`, `.btn`, `.pill`, `.md`, `.row` ...) in new code.

## Layout and text utility classes
`page` (max 860px centred, for reading), `page-wide` (max 1240px, boards), `u-row`, `u-row-wrap`, `u-stack`, `u-stack-lg`, `u-grow`, `u-spacer`, `u-grid-cards`, `t-title`, `t-h2`, `t-h3`, `t-muted`, `t-small`, `t-xs`, `t-mono`, `t-eyebrow`. `cx(...)` joins class names.

## Components
All props are typed; every component accepts `className` unless noted.

- **Button** `variant?: 'primary'|'secondary'|'ghost'|'danger'` (secondary), `size?: 'sm'|'md'|'lg'`, `icon?: ReactNode`, `loading?`, `block?`, plus button attributes. `<Button variant="primary" icon={<Plus size={15}/>} onClick={add}>New</Button>`
- **IconButton** `icon`, `label` (required; aria-label + tooltip), `variant?: 'ghost'|'secondary'`, `size?: 'sm'|'md'`, `active?`, `noTooltip?`. `<IconButton icon={<X size={15}/>} label="Close" onClick={close}/>`
- **Card** `padding?: 'none'|'sm'|'md'|'lg'`, `accent?: cssColour` (left bar), `interactive?` (hover lift, keyboard-clickable with onClick), `title?`, `actions?`. `<Card title="Sources" actions={<Badge>3</Badge>}>...</Card>`
- **Badge** `tone?: 'neutral'|'accent'|'ok'|'warn'|'danger'|'info'`, `dot?`, `icon?`. `<Badge tone="warn">Unverified</Badge>`
- **Tag** `color?: cssColour`, `icon?`, `onRemove?`. `<Tag color="#0d9488">rag</Tag>`
- **Kbd** `keys?: string` (space separated caps) or children. `<Kbd keys="Ctrl Enter"/>`
- **Kolam** `done`, `total`, `label`, `size?`. Lesson progress: one dot per lesson, a line woven round the read ones, closed when complete. Use it instead of a ring or bar for lessons.
- **Ring** `value: 0..1`, `size?=56`, `stroke?=5`, `color?` (pack accent), `label?`, children = centre content (default percentage; `{false}` = empty). `<Ring value={0.46}>46%</Ring>`
- **Bar** `value: 0..1`, `color?`, `height?=6`, `label?`, `active?` (shimmer). `<Bar value={p.progress} />`
- **Tabs** `items: {id,label,icon?,badge?,disabled?,hidden?}[]`, `value`, `onChange(id)`, `accent?`, `ariaLabel?`. `<Tabs items={t} value={tab} onChange={setTab}/>`
- **SegmentedControl<T>** `options: {value,label,icon?,disabled?}[]`, `value`, `onChange(v)`, `size?: 'sm'|'md'`, `ariaLabel?`. `<SegmentedControl value={m} onChange={setM} options={[{value:'a',label:'A'}]}/>`
- **Field** `label`, `hint?`, `error?`, `optional?`, children (node, or `(id) => node` to wire the label). `<Field label="Topic">{(id) => <Input id={id} .../>}</Field>`
- **Input** input attributes + `icon?`, `suffix?`, `invalid?`, `size?`; forwards ref. `<Input value={v} onChange={e=>setV(e.target.value)} icon={<Search size={14}/>}/>`
- **Textarea** textarea attributes + `invalid?`, `mono?`; forwards ref. `<Textarea rows={6} mono value={v} onChange={...}/>`
- **Select** select attributes + `options?: {value,label,disabled?}[]` (or `<option>` children), `size?`, `invalid?`. `<Select value={d} onChange={...} options={opts}/>`
- **Checkbox** `checked`, `onChange(checked: boolean)`, `label?`, `hint?`, `disabled?`. `<Checkbox checked={c} onChange={setC} label="Follow-ups"/>`
- **Modal** `open`, `onClose`, `title?`, `description?`, `footer?`, `size?: 'sm'|'md'|'lg'`, `locked?` (no Esc/backdrop close). `<Modal open={o} onClose={close} title="Delete?" footer={<Button>OK</Button>}>...</Modal>`
- **Drawer** `open`, `onClose`, `title?`, `side?: 'right'|'left'`, `width?=440`, `footer?`.
- **ToastProvider / useToast()** provider is already in App. `const t = useToast(); t.success('Saved', 'detail'); t.error(...); t.info(...); t.toast({title, message?, tone?, duration?, action?: {label,onClick}})`
- **PageHeader** `title`, `lead?`, `actions?`. The one page header: every top-level page and pack tab uses it so titles, spacing and right-aligned actions line up. Do not write `<h1>` by hand.
- **Menu** `label`, `items: (MenuItem | 'sep')[]`, `trigger({ open, toggle, ref })`, `align?`. Popover menu with outside-click, Esc and arrow-key handling. Use it instead of ad-hoc popovers.
- **EmptyState** `icon?`, `title`, `description?`, `action?`, `compact?`, `tone?: 'neutral'|'error'`. Use for empty, error and "connect an AI engine" states.
- **Skeleton** `width?`, `height?`, `radius?`, `lines?` (stacked text lines). `<Skeleton lines={3}/>`
- **Tooltip** `content`, `children` (one element), `side?: 'top'|'bottom'|'left'|'right'`, `delay?`.
- **Stepper** `steps: {id,label,hint?}[]`, `current` (0-based), `onSelect?(i)` (earlier steps only).
- **Tree<T>** generic editable tree. `nodes: TreeNode<T>[]` where `TreeNode = {id,label,data?: T,meta?: ReactNode,children?: TreeNode<T>[]}` (a defined `children` array = can hold children), `onChange(newNodes)` (whole tree), `selectedId?`, `onSelect?(id,node)`, `canRename|canReorder|canAdd|canDelete?` (all true), `createNode?(parent|null, depth) => TreeNode` (needed for Add buttons), `addLabel?(parent, depth)`, `renderMeta?(node, depth)`, `emptyLabel?`. Rename by double click / pencil.
- **CodeBlock** `code`, `language?`, `title?`, `maxHeight?`, `wrap?`, `copyable?=true`. `<CodeBlock language="sql" code={q}/>`
- **MarkdownView** `source` (GFM), `prose?` (16px/1.65 for lesson bodies). Fenced code uses CodeBlock; ```` ```mermaid ```` renders a diagram (lazy, theme-aware); http(s) links open through `window.study.openExternal`. `<MarkdownView prose source={lesson.bodyMd}/>`
- **SourceList** `sources: SourceRef[]`, `quietWhenEmpty?`. Empty list shows an "Unsourced" warning. Reachable state icons; click opens externally.

## Hooks and libs outside ui/
`lib/router.ts` (`useRoute`, `navigate`, `link`, `paths`), `lib/study.ts` (`usePacks`, `usePack`, `useProgress`, `useStats`, `useSettings`, `useJobs`, `useJob`, `trackJob`, `useAiStatus`, `hasAiEngine`, `invalidate`, `invalidateProgress`, `invalidatePack`, `saveSettings`), `lib/commands.ts` (`useCommands`), `lib/tutorContext.tsx` (`useTutorContext`), `lib/icons.tsx` (`PackIcon`).
