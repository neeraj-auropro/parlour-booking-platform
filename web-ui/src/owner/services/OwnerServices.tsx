import { useContext, useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { Button, EmptyState, ErrorState, Select, Skeleton, Switch, TextField } from '../../ui'
import { firebaseServiceStore } from './firebaseServiceStore'
import { ServiceStoreContext, type Menu } from './serviceStore'

import { checkService, EMPTY, rupees, type Field } from './checkService'

/**
 * Owner → Settings → Services (SET-002; prototype `#owner-services`). Services grouped by category in
 * menu order; "Add a service" opens a form below the list. Show/hide is SET-004, editing SET-003.
 */
export function OwnerServices() {
  const injected = useContext(ServiceStoreContext)
  const store = useMemo(() => injected ?? firebaseServiceStore(), [injected])
  const [menu, setMenu] = useState<Menu | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const [focusError, setFocusError] = useState(0)
  const addButton = useRef<HTMLDivElement>(null)
  const [returnFocus, setReturnFocus] = useState(0)

  useEffect(
    () =>
      store.watch(setMenu, () => {
        setLoadFailed(true)
      }),
    [store, attempt],
  )

  useEffect(() => {
    if (returnFocus) addButton.current?.querySelector('button')?.focus()
  }, [returnFocus])

  // After a failed save, take her to the first field with a problem (it may be off-screen on a phone).
  useEffect(() => {
    if (focusError) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [focusError])

  if (loadFailed)
    return (
      <ErrorState
        title="Couldn't load services."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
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
    const found = checkService(form, slotStep)
    setErrors(found)
    setFailed('')
    if (Object.keys(found).length) {
      setFocusError((n) => n + 1)
      return
    }
    const inCategory = services.filter((s) => s.categoryId === form.categoryId)
    const order = inCategory.reduce((max, s) => Math.max(max, s.order), 0) + 1
    const name = form.name.trim()
    // Sent without waiting for the server: offline it is queued and the live list shows it at once.
    // Only a refusal is reported.
    store
      .add({
        name,
        categoryId: form.categoryId,
        price: Number(form.price.trim()),
        minutes: Number(form.minutes.trim()),
        order,
        visible: true,
      })
      .catch(() => {
        setNotice('')
        setFailed(`Couldn't save ${name}. Try again.`)
      })
    setForm(EMPTY)
    setAdding(false)
    setNotice(`Added ${name}.`)
    setReturnFocus((n) => n + 1)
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
                <ul aria-label={c.name} className="flex flex-col gap-2">
                  {items.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{s.name}</p>
                        <p className="text-small text-muted">{`${String(s.minutes)} min · ${rupees(s.price)}`}</p>
                        {!s.visible && (
                          <p className="text-small font-semibold text-warning">Hidden from customers</p>
                        )}
                      </div>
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
      {adding ? (
        <form
          ref={formRef}
          onSubmit={save}
          noValidate
          aria-label="New service"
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
          <Button type="submit" block>
            Save service
          </Button>
          <Button
            variant="ghost"
            block
            onClick={() => {
              setAdding(false)
              setErrors({})
              setReturnFocus((n) => n + 1)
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
