import { useContext, useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, Dialog, EmptyState, ErrorState, Skeleton, TextField } from '../../ui'
import { CategoryStoreContext, type Category } from './categoryStore'
import { firebaseCategoryStore } from './firebaseCategoryStore'

function checkCategoryName(name: string): string | undefined {
  if (!name.trim()) return 'Enter a category name.'
  if (name.trim().length > 40) return 'Keep it to 40 characters or fewer.'
  return undefined
}

const SAVE_FAILED = "Couldn't save the change. Check your connection and try again."

/**
 * Owner → Settings → Categories (SET-001). Built from the UI kit (the prototype has no category screen).
 * The list is live: what she changes is what customers read at once. A category with services still
 * showing cannot be deleted until they are moved or hidden (AC-2). Changes are sent without waiting for
 * the server (offline they are queued and shown at once); a refused write shows a message. Keyboard focus
 * stays with the category she is working on, and moves are announced.
 */
export function OwnerCategories() {
  const injected = useContext(CategoryStoreContext)
  const store = useMemo(() => injected ?? firebaseCategoryStore(), [injected])
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  // Offline (or no server answer in time) with nothing kept on the phone; a later answer clears it (CX-013).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [newName, setNewName] = useState('')
  const [newError, setNewError] = useState<string>()
  const [editing, setEditing] = useState<{ id: string; name: string; error?: string } | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)
  const [checking, setChecking] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [cardMessage, setCardMessage] = useState<{ id: string; text: string } | null>(null)
  const [announce, setAnnounce] = useState('')
  const [focusLabel, setFocusLabel] = useState<string | null>(null)
  const page = useRef<HTMLElement>(null)

  // An empty answer from the phone's cache is not an answer: never the empty state before the server says so;
  // offline (or "online" with no internet, after a while) the error state instead (CX-013).
  useEffect(() => {
    const gate = serverGate(() => {
      setOffline(true)
    })
    const stop = store.watch(
      (next, meta) => {
        if (!gate.shows(next.length === 0, meta)) return
        setOffline(false)
        setCategories(next)
      },
      () => {
        setLoadFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, attempt])

  // Put focus back on a named control once the list has re-rendered (after a move, rename or cancel).
  useEffect(() => {
    if (!focusLabel || !page.current) return
    const target = [...page.current.querySelectorAll<HTMLElement>('button')].find(
      (b) => b.getAttribute('aria-label') === focusLabel,
    )
    target?.focus()
  }, [focusLabel, categories, editing])

  /** Send a write without waiting for the server; only a refusal is reported. */
  function send(write: Promise<void>, onFail: (text: string) => void = setMessage) {
    write.catch(() => {
      onFail(SAVE_FAILED)
    })
  }

  function add(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const error = checkCategoryName(newName)
    setNewError(error)
    if (error || !categories) return
    const next = categories.reduce((max, c) => Math.max(max, c.order), 0) + 1
    setMessage('')
    send(store.add(newName.trim(), next))
    setNewName('')
  }

  function move(index: number, by: -1 | 1) {
    if (!categories) return
    const ids = categories.map((c) => c.id)
    const [moved] = ids.splice(index, 1)
    const to = index + by
    ids.splice(to, 0, moved)
    const c = categories[index]
    setMessage('')
    send(store.reorder(ids))
    setAnnounce(`${c.name} moved to position ${String(to + 1)}.`)
    const direction = to === 0 ? 'down' : to === ids.length - 1 ? 'up' : by === -1 ? 'up' : 'down'
    setFocusLabel(`Move ${c.name} ${direction}`)
  }

  function stopRename(name: string) {
    setEditing(null)
    setFocusLabel(`Rename ${name}`)
  }

  function saveName(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editing) return
    const error = checkCategoryName(editing.name)
    if (error) {
      setEditing({ ...editing, error })
      return
    }
    const { id } = editing
    const name = editing.name.trim()
    send(store.rename(id, name), (text) => {
      setCardMessage({ id, text })
    })
    stopRename(name)
  }

  async function askDelete(c: Category) {
    if (checking) return
    setChecking(c.id)
    setCardMessage(null)
    try {
      const showing = await store.visibleServiceCount(c.id).catch(() => -1)
      if (showing < 0)
        setCardMessage({
          id: c.id,
          text: "Couldn't check its services. Check your connection and try again.",
        })
      else if (showing > 0)
        setCardMessage({
          id: c.id,
          text: `${c.name} still has ${String(showing)} ${showing === 1 ? 'service' : 'services'} showing. Move or hide them first.`,
        })
      else setDeleting(c)
    } finally {
      setChecking(null)
    }
  }

  if (loadFailed || offline)
    return (
      <ErrorState
        title="Couldn't load categories."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setOffline(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!categories) return <Skeleton label="Loading" />

  return (
    <section ref={page} data-area="owner-area" className="flex flex-col gap-4">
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
      <p role="status" className="sr-only">
        {announce}
      </p>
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
                <form onSubmit={saveName} noValidate className="flex flex-col gap-3">
                  <TextField
                    label={`Name for ${c.name}`}
                    maxLength={40}
                    autoFocus
                    value={editing.name}
                    error={editing.error}
                    onChange={(e) => {
                      setEditing({ id: c.id, name: e.target.value })
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit">Save name</Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        stopRename(c.name)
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
                      disabled={i === 0}
                      onClick={() => {
                        move(i, -1)
                      }}
                    >
                      <span aria-hidden="true">↑</span>
                    </Button>
                    <Button
                      variant="secondary"
                      aria-label={`Move ${c.name} down`}
                      disabled={i === categories.length - 1}
                      onClick={() => {
                        move(i, 1)
                      }}
                    >
                      <span aria-hidden="true">↓</span>
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label={`Rename ${c.name}`}
                      onClick={() => {
                        setFocusLabel(null)
                        setEditing({ id: c.id, name: c.name })
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      variant="danger"
                      aria-label={`Delete ${c.name}`}
                      loading={checking === c.id}
                      onClick={() => void askDelete(c)}
                    >
                      Delete
                    </Button>
                  </div>
                </>
              )}
              {cardMessage?.id === c.id && (
                <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
                  {cardMessage.text}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} noValidate className="flex flex-col gap-3">
        <TextField
          label="New category"
          maxLength={41}
          value={newName}
          error={newError}
          onChange={(e) => {
            setNewName(e.target.value)
          }}
        />
        <Button type="submit" block>
          Add a category
        </Button>
      </form>
      <Dialog
        open={deleting !== null}
        title={deleting ? `Delete ${deleting.name}?` : 'Delete category?'}
        onClose={() => {
          setDeleting(null)
        }}
      >
        <p className="text-muted">It has no services showing. This can’t be undone.</p>
        <Button
          variant="danger"
          block
          onClick={() => {
            const c = deleting
            if (!c) return
            send(store.remove(c.id))
            setDeleting(null)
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
