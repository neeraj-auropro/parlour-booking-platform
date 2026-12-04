import { Component, type ErrorInfo, type ReactNode } from 'react'
import { ErrorPanel } from './ErrorPanel'
import { logError } from './log'

interface State {
  error: unknown
}

/** Last line of defence around the whole app: never a blank screen (FND-005 AC-2). */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    logError(error, { where: 'app', componentStack: info.componentStack })
  }

  render() {
    if (this.state.error === null) return this.props.children
    return (
      <main className="min-h-screen bg-bg p-4 text-ink">
        <ErrorPanel
          onRetry={() => {
            this.setState({ error: null })
          }}
        />
      </main>
    )
  }
}
