import { useContext, useEffect, useId, useMemo, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { bookableServices } from '../../booking/bookable'
import { formatMinutes, hiddenNote, packageView } from '../../booking/packages'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, EmptyState, ErrorState, Skeleton, TextField } from '../../ui'
import { rupees } from '../services/checkService'
import { checkPackage, EMPTY_PACKAGE, type PackageField } from './checkPackage'
import { firebasePackageStore } from './firebasePackageStore'
import { PackageStoreContext, type PackageData } from './packageStore'

/**
 * Owner → Settings → Packages (SET-005; prototype `#owner-packages`). Each package shows what customers will
 * see — included services, total time and saving — or why it is hidden (V-1). "Add a package" opens a form
 * below the list. Editing, hiding and deleting packages are not part of this story (C-029).
 */
export function OwnerPackages() {
  const injected = useContext(PackageStoreContext)
  const store = useMemo(() => injected ?? firebasePackageStore(), [injected])
  const [data, setData] = useState<PackageData | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  // Offline (or no server answer in time) with nothing kept on the phone; a later answer clears it (CX-013).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(EMPTY_PACKAGE)
  const [errors, setErrors] = useState<Partial<Record<PackageField, string>>>({})
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const addButton = useRef<HTMLDivElement>(null)
  const [focusError, setFocusError] = useState(0)
  const [returnFocus, setReturnFocus] = useState(0)
  const servicesMsg = useId()

  // An empty answer from the phone's cache is not an answer: never the empty state before the server says so;
  // offline (or "online" with no internet, after a while) the error state instead (CX-013).
  useEffect(() => {
    const gate = serverGate(() => {
      setOffline(true)
    })
    const stop = store.watch(
      (next, meta) => {
        if (!gate.shows(!next.packages.length || !next.services.length || !next.categories.length, meta))
          return
        setOffline(false)
        setData(next)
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

  // After saving or cancelling, focus goes back to Add a package.
  useEffect(() => {
    if (returnFocus) addButton.current?.querySelector('button')?.focus()
  }, [returnFocus])

  // After a failed save, take her to the first field with a problem.
  useEffect(() => {
    if (focusError)
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus()
  }, [focusError])

  if (loadFailed || offline)
    return (
      <ErrorState
        title="Couldn't load packages."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setOffline(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!data) return <Skeleton label="Loading" />
  const { packages, services, categories } = data
  // Only services customers can book can go into a new package (a hidden one would hide it at once).
  const choices = bookableServices(services, categories)
  const picked = form.serviceIds.flatMap((id) => choices.filter((s) => s.id === id))
  const fullPrice = picked.reduce((sum, s) => sum + s.price, 0)
  const minutes = picked.reduce((sum, s) => sum + s.minutes, 0)
  const price = /^\d+$/.test(form.price.trim()) ? Number(form.price.trim()) : null

  function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    // A ticked service may have been hidden or removed elsewhere while the form was open: drop it and ask her
    // to check, rather than save a different package from the one she chose (SET-005 review).
    if (picked.length !== form.serviceIds.length) {
      setForm((f) => ({ ...f, serviceIds: picked.map((s) => s.id) }))
      setErrors({ services: 'A service you ticked is no longer on the menu. Check the list and save again.' })
      setFocusError((n) => n + 1)
      return
    }
    const found = checkPackage(form, fullPrice)
    setErrors(found)
    setFailed('')
    if (Object.keys(found).length) {
      setFocusError((n) => n + 1)
      return
    }
    const name = form.name.trim()
    const order = packages.reduce((max, p) => Math.max(max, p.order), 0) + 1
    // Sent without waiting for the server: offline it is queued and the live list shows it at once.
    store
      .add({
        name,
        price: Number(form.price.trim()),
        serviceIds: picked.map((s) => s.id),
        order,
        visible: true,
      })
      .catch(() => {
        setNotice('')
        setFailed(`Couldn't save ${name}. Try again.`)
      })
    setNotice(`Added ${name}.`)
    closeForm()
  }

  function closeForm() {
    setForm(EMPTY_PACKAGE)
    setErrors({})
    setAdding(false)
    setReturnFocus((n) => n + 1)
  }

  function toggle(id: string, on: boolean) {
    // Kept in the order she ticks them: that is the order customers see.
    setForm((f) => ({
      ...f,
      serviceIds: on ? [...f.serviceIds.filter((x) => x !== id), id] : f.serviceIds.filter((x) => x !== id),
    }))
    // An edited field's message goes away; the price check depends on the services too.
    setErrors((x) => ({
      ...x,
      services: undefined,
      price: x.price?.startsWith('The package price') ? undefined : x.price,
    }))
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
        <h1 className="font-heading text-heading">Packages</h1>
      </div>
      <p role="status" className={notice ? 'rounded-control bg-success-soft p-3 text-success' : 'sr-only'}>
        {notice}
      </p>
      {failed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {failed}
        </p>
      )}
      {packages.length === 0 ? (
        <EmptyState
          title="No packages yet"
          text="Bundle several services at one price, like a bridal package."
        />
      ) : (
        <ul aria-label="Packages" className="flex flex-col gap-3 wide:grid wide:grid-cols-2 wide:items-start">
          {packages.map((p) => {
            const view = packageView(p, services, categories)
            return (
              <li key={p.id} className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="min-w-0 font-semibold">{p.name}</h2>
                  <span className="font-semibold">{rupees(p.price)}</span>
                </div>
                <p className="text-small text-muted">{view.items.map((i) => i.name).join(', ')}</p>
                <p className="text-small">
                  {`${formatMinutes(view.minutes)} · customers save ${rupees(view.saving)}`}
                </p>
                {hiddenNote(view) && (
                  <p className="text-small font-semibold text-warning">{hiddenNote(view)}</p>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {adding ? (
        <form
          ref={formRef}
          onSubmit={save}
          noValidate
          aria-label="New package"
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4"
        >
          <TextField
            label="Name"
            maxLength={61}
            autoFocus
            value={form.name}
            error={errors.name}
            onChange={(e) => {
              setForm((f) => ({ ...f, name: e.target.value }))
              setErrors((x) => ({ ...x, name: undefined }))
            }}
          />
          <TextField
            label="Package price (₹)"
            inputMode="numeric"
            value={form.price}
            error={errors.price}
            onChange={(e) => {
              setForm((f) => ({ ...f, price: e.target.value }))
              setErrors((x) => ({ ...x, price: undefined }))
            }}
          />
          <fieldset
            aria-describedby={errors.services ? servicesMsg : undefined}
            data-invalid={errors.services ? true : undefined}
            tabIndex={errors.services ? -1 : undefined}
            className="flex flex-col gap-1"
          >
            <legend className="text-small font-semibold">Services included</legend>
            {choices.map((s) => (
              <label
                key={s.id}
                className="flex min-h-tap cursor-pointer items-center gap-3 border-b border-line py-2"
              >
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={form.serviceIds.includes(s.id)}
                  onChange={(e) => {
                    toggle(s.id, e.target.checked)
                  }}
                />
                <span className="min-w-0 flex-1">{s.name}</span>
                <span className="text-small text-muted">{`${String(s.minutes)} min · ${rupees(s.price)}`}</span>
              </label>
            ))}
            {errors.services && (
              <span id={servicesMsg} className="text-small text-danger">
                {errors.services}
              </span>
            )}
          </fieldset>
          {picked.length > 0 && (
            <p className="rounded-control bg-primary-soft p-3 text-small">
              {`Full price ${rupees(fullPrice)} · ${formatMinutes(minutes)}`}
              {price !== null && price > 0 && price < fullPrice
                ? ` · customers save ${rupees(fullPrice - price)}`
                : ''}
            </p>
          )}
          <Button type="submit" block>
            Save package
          </Button>
          <Button variant="ghost" block onClick={closeForm}>
            Cancel
          </Button>
        </form>
      ) : (
        <div ref={addButton} className="flex flex-col gap-2">
          {choices.length < 2 && (
            <p className="text-small text-muted">Add at least 2 services to the menu first.</p>
          )}
          <Button
            block
            disabled={choices.length < 2}
            onClick={() => {
              setNotice('')
              setFailed('')
              setAdding(true)
            }}
          >
            Add a package
          </Button>
        </div>
      )}
    </section>
  )
}
