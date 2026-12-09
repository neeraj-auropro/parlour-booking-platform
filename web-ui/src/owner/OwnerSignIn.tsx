import { useState, type SubmitEvent } from 'react'
import { signInMessage } from '../auth/errors'
import type { AuthBackend } from '../auth/backend'
import { Button, TextField } from '../ui'

/** Prototype `#owner-sign-in` (email + password; ACC-001). */
export function OwnerSignIn({ backend, notice }: { backend: AuthBackend; notice?: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await backend.signIn(email.trim(), password)
    } catch (err) {
      setError(signInMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-content flex-col justify-center bg-bg p-4 text-ink">
      <form
        onSubmit={(e) => void submit(e)}
        className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-card"
        noValidate
      >
        <h1 className="font-heading text-heading">Welcome back</h1>
        <p className="text-small text-muted">Only the owner&apos;s account can open this area.</p>
        {notice && (
          <p role="status" className="rounded-control bg-info-soft p-3 text-info">
            {notice}
          </p>
        )}
        <TextField
          label="Email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
          }}
          required
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
          }}
          required
        />
        {error && (
          <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy} block>
          Sign in
        </Button>
      </form>
    </main>
  )
}
