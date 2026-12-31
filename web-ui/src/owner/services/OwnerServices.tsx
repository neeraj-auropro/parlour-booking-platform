import { useContext, useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, EmptyState, ErrorState, Select, Skeleton, Switch, TextField } from '../../ui'
import { firebaseServiceStore } from './firebaseServiceStore'
import { ServiceStoreContext, type Menu, type Service } from './serviceStore'

import { checkService, DESCRIPTION_MAX, EMPTY, rupees, type Field } from './checkService'

/**
 * Owner → Settings → Services (SET-002; prototype `#owner-services`). Services grouped by category in
 * menu order; "Add a service" opens a form below the list. Show/hide is SET-004, editing SET-003.
 */
export function OwnerServices() {
  const injected = useContext(ServiceStoreContext)
  const store = useMemo(() => injected ?? firebaseServiceStore(), [injected])
  const [menu, setMenu] = useState<Menu | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  // Offline (or no server answer in time) with nothing kept on the phone; a later answer clears it (CX-013).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Service | null>(null)
  // Where focus goes once the list shows the change: a service id, '' for Add a service, null when done.
  const pendingFocus = useRef<string | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const [focusError, setFocusError] = useState(0)
  const addButton = useRef<HTMLDivElement>(null)
  const [returnFocus, setReturnFocus] = useState(0)

  // An empty answer from the phone's cache is not an answer: never the empty state before the server says so;
  // offline (or "online" with no internet, after a while) the error state instead (CX-013).
  useEffect(() => {
    const gate = serverGate(() => {
      setOffline(true)
    })
    const stop = store.watch(
      (next, meta) => {
        if (!gate.shows(!next.categories.length || !next.services.length, meta)) return
        setOffline(false)
        setMenu(next)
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

  // After saving or cancelling, focus goes back to the button she came from: that service's Edit, found
  // by id (a rename or a duplicate name cannot mislead it), or Add a service. Re-tried as the live list
  // updates, because the saved change can arrive in a later snapshot; done once it lands.
  useEffect(() => {
    const target = pendingFocus.current
    if (target === null) return
    const back = target
      ? document.querySelector<HTMLElement>(`[data-edit-service="${CSS.escape(target)}"]`)
      : addButton.current?.querySelector('button')
    if (!back) return
    back.focus()
    pendingFocus.current = null
  }, [returnFocus, menu])

  // After a failed save, take her to the first field with a problem (it may be off-screen on a phone).
  useEffect(() => {
    if (focusError) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [focusError])

  if (loadFailed || offline)
    return (
      <ErrorState
        title="Couldn't load services."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setOffline(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!menu) return <Skeleton label="Loading" />
  const { categories, services, slotStep } = menu

  const set = (field: Field) => (value: string) => {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const found = checkService(form, slotStep, editing?.minutes)
    setErrors(found)
    setFailed('')
    if (Object.keys(found).length) {
      setFocusError((n) => n + 1)
      return
    }
    const inCategory = services.filter((s) => s.categoryId === form.categoryId)
    const nextOrder = inCategory.reduce((max, s) => Math.max(max, s.order), 0) + 1
    const name = form.name.trim()
    const description = form.description.trim()
    const details = {
      name,
      categoryId: form.categoryId,
      price: Number(form.price.trim()),
      minutes: Number(form.minutes.trim()),
    }
    // Sent without waiting for the server: offline it is queued and the live list shows it at once.
    // Only a refusal is reported.
    // Editing sends only what the form owns; `visible` (the switch) and `order` stay as they are now in the
    // live list, so a change made while the form was open is never undone.
    const live = editing ? services.find((s) => s.id === editing.id) : undefined
    if (editing && !live) {
      setNotice('')
      setFailed(`${editing.name} no longer exists.`)
      closeForm('')
      return
    }
    // The description is stored only when it has text (CX-002 V-1): a new service without one has no field, and an
    // edit sends it only when it changed — '' asks the store to remove it.
    const text = description !== (live?.description ?? '') ? { description } : {}
    const write = live
      ? store.update(
          live.id,
          live.categoryId === details.categoryId
            ? { ...details, ...text }
            : { ...details, ...text, order: nextOrder },
        )
      : store.add({ ...details, ...(description ? { description } : {}), order: nextOrder, visible: true })
    write.catch(() => {
      setNotice('')
      setFailed(`Couldn't save ${name}. Try again.`)
    })
    setNotice(live ? `Saved ${name}.` : `Added ${name}.`)
    closeForm(live ? live.id : '')
  }

  function closeForm(focusTarget: string) {
    setForm(EMPTY)
    setErrors({})
    setAdding(false)
    setEditing(null)
    pendingFocus.current = focusTarget
    setReturnFocus((n) => n + 1)
  }

  function startEdit(s: Service) {
    setNotice('')
    setFailed('')
    setAdding(false)
    setErrors({})
    setEditing(s)
    setForm({
      name: s.name,
      categoryId: s.categoryId,
      price: String(s.price),
      minutes: String(s.minutes),
      description: s.description ?? '',
    })
  }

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
        <h1 className="font-heading text-heading">Services</h1>
      </div>
      <p role="status" className={notice ? 'rounded-control bg-success-soft p-3 text-success' : 'sr-only'}>
        {notice}
      </p>
      {failed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {failed}
        </p>
      )}
      {categories.length === 0 ? (
        <EmptyState title="Add a category first" text="Services are grouped by category on the menu." />
      ) : (
        categories.map((c) => {
          const items = services.filter((s) => s.categoryId === c.id)
          return (
            <div key={c.id} className="flex flex-col gap-2">
              <h2 className="font-semibold text-muted">{c.name}</h2>
              {items.length === 0 ? (
                <p className="text-small text-muted">No services yet.</p>
              ) : (
                <ul
                  aria-label={c.name}
                  className="flex flex-col gap-2 wide:grid wide:grid-cols-2 wide:items-start"
                >
                  {items.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{s.name}</p>
                        <p className="text-small text-muted">{`${String(s.minutes)} min · ${rupees(s.price)}`}</p>
                        {s.description?.trim() && <p className="text-small text-muted">{s.description}</p>}
                        {!s.visible && (
                          <p className="text-small font-semibold text-warning">Hidden from customers</p>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        aria-label={`Edit ${s.name}`}
                        data-edit-service={s.id}
                        onClick={() => {
                          startEdit(s)
                        }}
                      >
                        Edit
                      </Button>
                      <Switch
                        checked={s.visible}
                        label={`${s.name} shown`}
                        onChange={(visible) => {
                          // Sent without waiting for the server (offline-safe); only a refusal is reported.
                          setFailed('')
                          setNotice(
                            visible
                              ? `${s.name} is shown to customers.`
                              : `${s.name} is hidden from customers.`,
                          )
                          store.setVisible(s.id, visible).catch(() => {
                            setNotice('')
                            setFailed(`Couldn't change ${s.name}. Try again.`)
                          })
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })
      )}
      {adding || editing ? (
        <form
          ref={formRef}
          key={editing?.id ?? 'new'}
          onSubmit={save}
          noValidate
          aria-label={editing ? `Edit ${editing.name}` : 'New service'}
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4"
        >
          <TextField
            label="Name"
            maxLength={61}
            autoFocus
            value={form.name}
            error={errors.name}
            onChange={(e) => {
              set('name')(e.target.value)
            }}
          />
          <Select
            label="Category"
            value={form.categoryId}
            error={errors.categoryId}
            options={[
              { value: '', label: 'Choose a category' },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
            onChange={(e) => {
              set('categoryId')(e.target.value)
            }}
          />
          <TextField
            label="Price (₹)"
            inputMode="numeric"
            value={form.price}
            error={errors.price}
            onChange={(e) => {
              set('price')(e.target.value)
            }}
          />
          <TextField
            label="Duration (minutes)"
            inputMode="numeric"
            hint={`In steps of ${String(slotStep)} minutes.`}
            value={form.minutes}
            error={errors.minutes}
            onChange={(e) => {
              set('minutes')(e.target.value)
            }}
          />
          <TextField
            label="Description (optional)"
            // Room to paste a little over the limit, so the 120-character message names the problem.
            maxLength={DESCRIPTION_MAX * 2}
            hint={`Up to ${String(DESCRIPTION_MAX)} characters, shown on the menu.`}
            value={form.description}
            error={errors.description}
            onChange={(e) => {
              set('description')(e.target.value)
            }}
          />
          <Button type="submit" block>
            {editing ? 'Save changes' : 'Save service'}
          </Button>
          <Button
            variant="ghost"
            block
            onClick={() => {
              closeForm(editing ? editing.id : '')
            }}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <div ref={addButton}>
          <Button
            block
            disabled={categories.length === 0}
            onClick={() => {
              setNotice('')
              setAdding(true)
            }}
          >
            Add a service
          </Button>
        </div>
      )}
    </section>
  )
}
