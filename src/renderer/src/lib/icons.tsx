import { BookOpen, icons, type LucideProps } from 'lucide-react'

/** Renders a lucide icon by name ("Database", "Cpu"); falls back to BookOpen for unknown names. */
export function PackIcon({ name, ...props }: { name: string } & LucideProps): JSX.Element {
  const Cmp = (icons as Record<string, React.ComponentType<LucideProps> | undefined>)[name] ?? BookOpen
  return <Cmp {...props} />
}
