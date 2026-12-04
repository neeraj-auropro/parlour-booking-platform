import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { axeViolations } from '../test/axe'
import {
  BottomSheet,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  TextField,
  Toast,
} from './index'

const classes = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

function DialogHarness({ sheet = false }: { sheet?: boolean }) {
  const [open, setOpen] = useState(false)
  const Comp = sheet ? BottomSheet : Dialog
  return (
    <>
      <Button
        onClick={() => {
          setOpen(true)
        }}
      >
        Open
      </Button>
      <Comp
        open={open}
        title="Cancel booking?"
        onClose={() => {
          setOpen(false)
        }}
      >
        <p>The time becomes free for others.</p>
        <Button variant="secondary">Keep</Button>
        <Button variant="danger">Cancel it</Button>
      </Comp>
    </>
  )
}

describe('Button', () => {
  it('AC-1: Button works by keyboard, matches the prototype variants and has no a11y violations', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(<Button onClick={onClick}>Book now</Button>)
    const btn = screen.getByRole('button', { name: 'Book now' })
    expect(classes(btn)).toEqual(expect.arrayContaining(['bg-primary', 'text-primary-ink', 'rounded-round']))
    await user.tab()
    expect(btn).toHaveFocus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(onClick).toHaveBeenCalledTimes(2)
    expect(await axeViolations()).toEqual([])
  })

  it('AC-1: Button variants use the prototype tokens', () => {
    const want: Record<string, string[]> = {
      secondary: ['bg-surface', 'text-ink', 'border-line'],
      ghost: ['text-primary'],
      danger: ['bg-danger-soft', 'text-danger'],
      success: ['bg-success', 'text-primary-ink'],
    }
    for (const [variant, cls] of Object.entries(want)) {
      render(<Button variant={variant as 'secondary'}>{variant}</Button>)
      expect(classes(screen.getByRole('button', { name: variant }))).toEqual(expect.arrayContaining(cls))
    }
  })

  it('AC-1: Button disabled and loading states cannot be activated and are announced', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(
      <>
        <Button disabled onClick={onClick}>
          Save
        </Button>
        <Button loading onClick={onClick}>
          Send request
        </Button>
      </>,
    )
    const disabled = screen.getByRole('button', { name: 'Save' })
    const loading = screen.getByRole('button', { name: /Send request/ })
    expect(disabled).toBeDisabled()
    expect(loading).toHaveAttribute('aria-disabled', 'true')
    expect(loading).toHaveAttribute('aria-busy', 'true')
    loading.focus()
    expect(loading).toHaveFocus() // stays focusable while loading, so keyboard focus is not lost
    await user.click(disabled)
    await user.click(loading)
    expect(onClick).not.toHaveBeenCalled()
    expect(await axeViolations()).toEqual([])
  })
})

describe('TextField and Select', () => {
  it('AC-1: TextField is labelled, typable, and links its hint and error', async () => {
    const user = userEvent.setup()
    render(
      <>
        <TextField label="Name" hint="As on WhatsApp" />
        <TextField label="Phone" error="Enter a 10-digit mobile number." defaultValue="98765" />
      </>,
    )
    const name = screen.getByRole('textbox', { name: 'Name' })
    await user.click(name)
    await user.keyboard('Sneha')
    expect(name).toHaveValue('Sneha')
    expect(name).toHaveAccessibleDescription('As on WhatsApp')
    const phone = screen.getByRole('textbox', { name: 'Phone' })
    expect(phone).toHaveAttribute('aria-invalid', 'true')
    expect(phone).toHaveAccessibleDescription('Enter a 10-digit mobile number.')
    expect(classes(phone)).toContain('border-danger')
    expect(await axeViolations()).toEqual([])
  })

  it('AC-1: TextField with an empty error still links its hint', () => {
    render(<TextField label="Email" hint="We only use it for booking updates" error="" />)
    const email = screen.getByRole('textbox', { name: 'Email' })
    expect(email).toHaveAccessibleDescription('We only use it for booking updates')
    expect(email).not.toHaveAttribute('aria-invalid')
  })

  it('AC-1: TextField disabled cannot be typed into', async () => {
    const user = userEvent.setup()
    render(<TextField label="Email" disabled />)
    const email = screen.getByRole('textbox', { name: 'Email' })
    await user.type(email, 'x')
    expect(email).toHaveValue('')
  })

  it('AC-1: Select is labelled and operable by keyboard', async () => {
    const user = userEvent.setup()
    const options = [
      { value: 'thr', label: 'Threading' },
      { value: 'fac', label: 'Facial' },
    ]
    render(<Select label="Category" options={options} error="Pick one" />)
    const select = screen.getByRole('combobox', { name: 'Category' })
    await user.tab()
    expect(select).toHaveFocus()
    await user.selectOptions(select, 'fac')
    expect(select).toHaveValue('fac')
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(select).toHaveAccessibleDescription('Pick one')
    expect(await axeViolations()).toEqual([])
  })
})

describe('Dialog and BottomSheet', () => {
  it('AC-1: Dialog is a labelled modal dialog closable by Escape and its close button', async () => {
    const user = userEvent.setup()
    render(<DialogHarness />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    const dialog = screen.getByRole('dialog', { name: 'Cancel booking?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(await axeViolations()).toEqual([])
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  for (const sheet of [false, true]) {
    it(`V-2: ${sheet ? 'bottom sheet' : 'dialog'} traps focus and returns it to the trigger`, async () => {
      const user = userEvent.setup()
      render(<DialogHarness sheet={sheet} />)
      const trigger = screen.getByRole('button', { name: 'Open' })
      await user.click(trigger)
      const dialog = screen.getByRole('dialog')
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
      const focusables = [...dialog.querySelectorAll<HTMLElement>('button')]
      focusables[focusables.length - 1].focus()
      await user.tab()
      expect(focusables[0]).toHaveFocus()
      await user.tab({ shift: true })
      expect(focusables[focusables.length - 1]).toHaveFocus()
      for (let i = 0; i < 5; i++) await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
      await user.keyboard('{Escape}')
      expect(trigger).toHaveFocus()
    })
  }

  it('V-2: while a dialog is open the page behind is inert and does not scroll; both are restored on close', async () => {
    const user = userEvent.setup()
    const { container } = render(<DialogHarness />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(container).toHaveAttribute('inert')
    expect(document.body.style.overflow).toBe('hidden')
    expect(screen.getByRole('dialog').closest('[inert]')).toBeNull()
    await user.click(screen.getByTestId('dialog-backdrop'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(container).not.toHaveAttribute('inert')
    expect(document.body.style.overflow).toBe('')
  })

  it('V-2: if the opener is gone when the dialog closes, focus goes to the main region, not nowhere', async () => {
    function RemovesOpener() {
      const [open, setOpen] = useState(false)
      const [shown, setShown] = useState(true)
      return (
        <main>
          {shown && (
            <Button
              onClick={() => {
                setOpen(true)
              }}
            >
              Confirm
            </Button>
          )}
          <Dialog
            open={open}
            title="Done"
            onClose={() => {
              setShown(false)
              setOpen(false)
            }}
          >
            <p>Confirmed.</p>
          </Dialog>
        </main>
      )
    }
    const user = userEvent.setup()
    render(<RemovesOpener />)
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('main')).toHaveFocus()
  })
})

describe('Feedback components', () => {
  it('AC-1: Toast uses a live region that stays mounted and only its text changes', () => {
    const msg = 'Confirmed — the customer is notified.'
    const { rerender } = render(<Toast open={false} message={msg} onDismiss={() => undefined} />)
    const region = screen.getByRole('status')
    expect(region).toBeEmptyDOMElement()
    rerender(<Toast open message={msg} onDismiss={() => undefined} />)
    expect(screen.getByRole('status')).toBe(region)
    expect(region).toHaveTextContent(msg)
  })

  it('AC-1: Toast dismisses itself once, even when the parent re-renders with a new callback', () => {
    vi.useFakeTimers()
    try {
      const calls: string[] = []
      const { rerender } = render(
        <Toast open message="Saved" onDismiss={() => calls.push('a')} duration={2000} />,
      )
      vi.advanceTimersByTime(1500)
      rerender(<Toast open message="Saved" onDismiss={() => calls.push('b')} duration={2000} />)
      vi.advanceTimersByTime(500)
      expect(calls).toEqual(['b'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('AC-1: Skeleton is announced as loading and hides its blocks from screen readers', async () => {
    render(<Skeleton lines={3} label="Loading services" />)
    const box = screen.getByLabelText('Loading services')
    expect(box).toHaveAttribute('aria-busy', 'true')
    expect(box.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3)
    expect(await axeViolations()).toEqual([])
  })

  it('AC-1: EmptyState and ErrorState explain and offer an action, ErrorState as an alert with Try again', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(
      <>
        <EmptyState
          title="No bookings yet"
          text="Your visits appear here."
          action={<Button>Book a visit</Button>}
        />
        <ErrorState message="Check your connection." onRetry={onRetry} />
      </>,
    )
    expect(screen.getByRole('heading', { name: 'No bookings yet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book a visit' })).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Check your connection.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(await axeViolations()).toEqual([])
  })
})

function Everything() {
  return (
    <>
      <Button>Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="ghost">Ghost</Button>
      <Button loading>Loading</Button>
      <TextField label="Field" error="Bad" />
      <Select label="Pick" options={[{ value: 'a', label: 'A' }]} />
      <Dialog open title="Dialog" onClose={() => undefined}>
        <p>Body</p>
      </Dialog>
      <Toast open message="Saved" onDismiss={() => undefined} />
      <Skeleton />
      <EmptyState title="Empty" text="Nothing" />
      <ErrorState message="Oops" onRetry={() => undefined} />
    </>
  )
}

describe('motion and touch targets', () => {
  it('AC-2: transitions follow the motion token and animations are motion-safe only', () => {
    render(<Everything />)
    const all = [...document.body.querySelectorAll('[class]')].flatMap(classes)
    const badAnimate = all.filter((c) => c.includes('animate-') && !c.startsWith('motion-safe:'))
    expect(badAnimate).toEqual([])
    const withTransition = [...document.body.querySelectorAll('[class]')].filter((el) =>
      classes(el).some((c) => c.startsWith('transition')),
    )
    expect(withTransition.length).toBeGreaterThan(0)
    for (const el of withTransition) expect(classes(el)).toContain('duration-[var(--motion)]')
  })

  it('V-1: every interactive component has a 48 px minimum touch target', () => {
    render(<Everything />)
    const interactive = [...document.body.querySelectorAll('button, input, select, a[href]')]
    expect(interactive.length).toBeGreaterThanOrEqual(8)
    const small = interactive.filter((el) => !classes(el).includes('min-h-tap'))
    expect(small.map((el) => el.outerHTML.slice(0, 80))).toEqual([])
  })
})
