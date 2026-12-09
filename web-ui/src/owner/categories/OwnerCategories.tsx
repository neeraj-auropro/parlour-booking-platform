import { useContext, useEffect, useMemo, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { Button, Dialog, EmptyState, ErrorState, Skeleton, TextField } from '../../ui'
import { CategoryStoreContext, type Category } from './categoryStore'
import { firebaseCategoryStore } from './firebaseCategoryStore'

function checkCategoryName(name: string): string | undefined {
  if (!name.trim()) return 'Enter a category name.'
  if (name.trim().length > 40) return 'Keep it to 40 characters or fewer.'
  return undefined
}

/**
 * Owner → Settings → Categories (SET-001). Built from the UI kit (the prototype has no category screen).
 * The list is live: what she changes is what customers read at once. A category with services still
 * showing cannot be deleted until they are moved or hidden (AC-2). One readable column on any screen.
 */
export function OwnerCategories() {
  const injected = useContext(CategoryStoreContext)
  const store = useMemo(() => injected ?? firebaseCategoryStore(), [injected])
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [newName, setNewName] = useState('')
  const [newError, setNewError] = useState<string>()
  const [editing, setEditing] = useState<{ id: string; name: string; error?: string } | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(
    () =>
      store.watch(setCategories, () => {
        setLoadFailed(true)
      }),
    [store, attempt],
  )

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch {
      setMessage("Couldn't save the change. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }

  async function add(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const error = checkCategoryName(newName)
    setNewError(error)
    if (error || !categories) return
    const next = categories.reduce((max, c) => Math.max(max, c.order), 0) + 1
    await run(async () => {
      await store.add(newName.trim(), next)
      setNewName('')
    })
  }

  async function saveName(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editing) return
    const error = checkCategoryName(editing.name)
    if (error) {
      setEditing({ ...editing, error })
      return
    }
    const { id, name } = editing
    await run(async () => {
      await store.rename(id, name.trim())
      setEditing(null)
    })
  }

  async function askDelete(c: Category) {
    setMessage('')
    const showing = await store.visibleServiceCount(c.id).catch(() => -1)
    if (showing < 0) setMessage("Couldn't check its services. Check your connection and try again.")
    else if (showing > 0)
      setMessage(
        `${c.name} still has ${String(showing)} ${showing === 1 ? 'service' : 'services'} showing. Move or hide them first.`,
      )
    else setDeleting(c)
  }

  if (loadFailed)
    return (
      <ErrorState
        title="Couldn't load categories."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!categories) return <Skeleton label="Loading" />

  return (
    <section data-area="owner-area" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          to="/owner/settings"
          aria-label="Back to settings"
          className="min-h-tap min-w-tap inline-flex items-center justify-center rounded-round border border-line bg-surface"
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <h1 className="font-heading text-heading">Categories</h1>
      </div>
      <p className="text-muted">Customers see services grouped in this order.</p>
      {message && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {message}
        </p>
      )}
      {categories.length === 0 ? (
        <EmptyState title="No categories yet" text="Add one below to start your menu." />
      ) : (
        <ul aria-label="Categories" className="flex flex-col gap-3">
          {categories.map((c, i) => (
            <li key={c.id} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
              {editing?.id === c.id ? (
                <form onSubmit={(e) => void saveName(e)} noValidate className="flex flex-col gap-3">
                  <TextField
                    label={`Name for ${c.name}`}
                    maxLength={40}
                    value={editing.name}
                    error={editing.error}
                    onChange={(e) => {
                      setEditing({ id: c.id, name: e.target.value })
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" loading={busy}>
                      Save name
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setEditing(null)
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  <h2 className="font-semibold">{c.name}</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      aria-label={`Move ${c.name} up`}

                      disabled={i === 0 || busy}
                      onClick={() => void run(() => store.swap(c, categories[i - 1]))}
                    >
                      <span aria-hidden="true">↑</span>
                    </Button>
                    <Button
                      variant="secondary"
                      aria-label={`Move ${c.name} down`}

                      disabled={i === categories.length - 1 || busy}
                      onClick={() => void run(() => store.swap(c, categories[i + 1]))}
                    >
                      <span aria-hidden="true">↓</span>
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label={`Rename ${c.name}`}

                      onClick={() => {
                        setEditing({ id: c.id, name: c.name })
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      variant="danger"
                      aria-label={`Delete ${c.name}`}

                      onClick={() => void askDelete(c)}
                    >
                      Delete
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => void add(e)} noValidate className="flex flex-col gap-3">
        <TextField
          label="New category"
          maxLength={41}
          value={newName}
          error={newError}
          onChange={(e) => {
            setNewName(e.target.value)
          }}
        />
        <Button type="submit" block loading={busy}>
          Add a category
        </Button>
      </form>
      <Dialog
        open={deleting !== null}
        title={`Delete ${deleting?.name ?? ''}?`}
        onClose={() => {
          setDeleting(null)
        }}
      >
        <p className="text-muted">It has no services showing. This can’t be undone.</p>
        <Button
          variant="danger"
          block
          loading={busy}
          onClick={() => {
            const c = deleting
            if (!c) return
            void run(async () => {
              await store.remove(c.id)
              setDeleting(null)
            })
          }}
        >
          Delete
        </Button>
        <Button
          variant="secondary"
          block
          onClick={() => {
            setDeleting(null)
          }}
        >
          Cancel
        </Button>
      </Dialog>
    </section>
  )
}
