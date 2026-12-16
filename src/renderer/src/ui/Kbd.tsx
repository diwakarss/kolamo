export interface KbdProps {
  /** Either a single label ("Ctrl K") or children. Spaces in `keys` split into separate caps. */
  keys?: string
  children?: React.ReactNode
}

export function Kbd({ keys, children }: KbdProps): JSX.Element {
  if (keys) {
    return (
      <span className="ui-kbd-group">
        {keys.split(' ').map((k, i) => (
          <kbd key={i} className="ui-kbd">{k}</kbd>
        ))}
      </span>
    )
  }
  return <kbd className="ui-kbd">{children}</kbd>
}
