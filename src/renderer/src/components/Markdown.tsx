import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

// Markdown with GitHub-flavoured extensions. Links open externally (target=_blank is
// routed through the main process's window-open guard to the OS browser).
export function Markdown(props: { children: string }): JSX.Element {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, ...rest }) => (
            <a {...rest} target="_blank" rel="noreferrer">
              {children}
            </a>
          )
        }}
      >
        {props.children}
      </ReactMarkdown>
    </div>
  )
}
