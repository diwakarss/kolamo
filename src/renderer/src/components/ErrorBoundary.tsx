import { AlertTriangle } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button, EmptyState } from '../ui'

interface State { error: Error | null }

/** Catches render errors in a subtree and offers a retry. `resetKey` change (e.g. the route) clears the error. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error): State {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ui] render error', error, info.componentStack)
  }
  componentDidUpdate(prev: { resetKey?: string }): void {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }
  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <EmptyState
        tone="error"
        icon={<AlertTriangle size={24} />}
        title="This screen hit a problem"
        description={this.state.error.message || 'Something unexpected happened while drawing this screen.'}
        action={
          <>
            <Button variant="primary" onClick={() => this.setState({ error: null })}>Try again</Button>
            <Button onClick={() => { window.location.hash = '#/' }}>Go to Library</Button>
          </>
        }
      />
    )
  }
}
