import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { Block } from '../booking/blocks'
import { DAYS } from '../booking/slots'
import { useI18n } from '../i18n/useI18n'
import { EmptyState, ErrorState, Skeleton } from '../ui'
import { BASE_CONTROL } from '../ui/Button'
import { defaultHomeStore, mapsHref, telHref, whatsappHref } from './homeData'
import { InstallBanner } from '../install/InstallBanner'
import { HomeStoreContext, type ParlourHome } from './homeStore'
import { activeOffers, endsInLabel, type Offer } from './offers'
import { openStatus, statusLabel, type OpenStatus } from './openNow'
import type { HomeReview } from './reviews'
import { useOfferClock } from './useOfferClock'

/** Shown before the owner has set the parlour up (C-008 placeholder name). */
const FALLBACK_NAME = 'Parlour'
const CARD = 'flex flex-col gap-2 rounded-card border border-line bg-surface p-4'

/**
 * Placeholder hero art (C-008, C-048): drawn inline in token colours, so it costs no extra download and never
 * shifts the layout. Replace with the parlour's real photo when she sends one.
 */
function HeroArt() {
  const { t } = useI18n()
  const petals = [0, 72, 144, 216, 288]
  return (
    <svg
      viewBox="0 0 160 160"
      role="img"
      aria-label={t('home.heroArtLabel')}
      className="size-hero-art shrink-0 fill-on-hero stroke-on-hero"
    >
      <circle cx="80" cy="80" r="76" fillOpacity=".14" stroke="none" />
      <circle cx="80" cy="80" r="56" fillOpacity=".12" stroke="none" />
      <path
        d="M80 150c0-34 4-58 18-78"
        fill="none"
        strokeOpacity=".8"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M84 118c-18-2-30-12-34-28 16 0 28 10 34 28z" fillOpacity=".55" stroke="none" />
      <path d="M90 100c12-12 26-16 40-12-6 14-20 20-40 12z" fillOpacity=".45" stroke="none" />
      <g transform="translate(100 56)" stroke="none">
        {petals.map((a) => (
          <ellipse
            key={a}
            rx="10"
            ry="18"
            fillOpacity=".9"
            transform={`rotate(${String(a)}) translate(0 -22)`}
          />
        ))}
        <circle r="9" className="fill-accent" />
      </g>
      <g transform="translate(52 64) scale(.6)" stroke="none">
        {petals.map((a) => (
          <ellipse
            key={a}
            rx="10"
            ry="18"
            fillOpacity=".7"
            transform={`rotate(${String(a)}) translate(0 -22)`}
          />
        ))}
        <circle r="9" className="fill-accent" />
      </g>
    </svg>
  )
}

function Hours({ home }: { home: ParlourHome }) {
  const { t, fmt } = useI18n()
  const open = DAYS.filter(({ key }) => home.hours[key])
  if (open.length === 0) return <p className="text-muted">{t('home.hours.soon')}</p>
  return (
    <>
      <dl className="flex flex-col gap-1 text-small">
        {DAYS.map(({ key }) => {
          const day = home.hours[key]
          return (
            <div key={key} className="flex justify-between gap-3">
              <dt>{fmt.weekday(key)}</dt>
              <dd className="text-muted">
                {day
                  ? t('home.hours.range', { open: fmt.time(day.open), close: fmt.time(day.close) })
                  : t('home.hours.closed')}
              </dd>
            </div>
          )
        })}
      </dl>
      {home.breaks.map((b) => (
        <p key={b.start} className="text-small text-muted">
          {t('home.hours.break', { start: fmt.time(b.start), end: fmt.time(b.end) })}
        </p>
      ))}
    </>
  )
}

const BADGE: Record<OpenStatus['kind'], string> = {
  open: 'bg-success-soft text-success',
  opens: 'bg-warning-soft text-warning',
  closed: 'bg-danger-soft text-danger',
}

/** CX-003: Open now / Opens at / Closed today, re-read every 30 seconds so it flips while the page is open. */
const systemNow = () => new Date()

function OpenBadge({ home, blocks, now }: { home: ParlourHome; blocks: Block[]; now: () => Date }) {
  const { lang } = useI18n()
  const read = () => openStatus(now(), home.hours, home.breaks, blocks)
  const [status, setStatus] = useState(read)
  useEffect(() => {
    const tick = () => {
      setStatus(openStatus(now(), home.hours, home.breaks, blocks))
    }
    tick()
    const id = setInterval(tick, 30_000)
    // Background tabs and a resumed home-screen app throttle timers: re-read as soon as she comes back.
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [home, blocks, now])
  return (
    <p className={`self-start rounded-round px-3 py-1 text-small font-semibold ${BADGE[status.kind]}`}>
      <span aria-hidden="true">● </span>
      {statusLabel(status, lang)}
    </p>
  )
}

/**
 * CX-004: the offers still running, soonest-ending first, as the prototype's card — what the offer is, "Ends in …"
 * and See (the menu). The countdown follows the clock and each card leaves on its own when its offer ends (C-075).
 */
function OfferCards({ offers, now }: { offers: Offer[]; now: () => Date }) {
  const { lang, t } = useI18n()
  const at = useOfferClock(now, offers)
  const shown = activeOffers(offers, at)
  if (!shown.length) return null
  return (
    <section aria-label={t('home.offers.label')} className="flex flex-col gap-3">
      {shown.map((o) => (
        <article
          key={o.id}
          aria-labelledby={`offer-${o.id}`}
          className="flex items-center gap-3 rounded-card bg-warning-soft p-4"
        >
          <div className="min-w-0 flex-1">
            <p id={`offer-${o.id}`} className="font-semibold">
              {o.title}
            </p>
            <p className="text-small text-muted">{endsInLabel(o.endsAt.getTime() - at.getTime(), lang)}</p>
          </div>
          <Link
            to="/menu"
            aria-label={t('home.offers.seeLabel', { title: o.title })}
            className={`${BASE_CONTROL} shrink-0 border-line bg-surface text-ink`}
          >
            {t('home.offers.see')}
          </Link>
        </article>
      ))}
    </section>
  )
}

/**
 * CX-008 (prototype `#home` "What customers say"): approved reviews as a row of cards she swipes, snapping to each
 * card. It never moves by itself (WCAG 2.2.2). The Gallery link sits beside the heading (C-056); with no reviews
 * only that link shows.
 */
function CustomerReviews({ reviews }: { reviews: HomeReview[] }) {
  const { t } = useI18n()
  if (!reviews.length)
    return (
      <Link to="/gallery" className="self-start font-semibold text-primary underline">
        {t('home.reviews.galleryOnly')}
      </Link>
    )
  return (
    <section aria-labelledby="reviews-title" className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="reviews-title" className="font-heading text-title">
          {t('home.reviews.title')}
        </h2>
        <Link to="/gallery" className="font-semibold text-primary underline">
          {t('home.reviews.gallery')}
        </Link>
      </div>
      {/* It scrolls sideways, so it takes focus: arrow keys scroll it (axe: scrollable-region-focusable). */}
      <ul
        aria-label={t('home.reviews.listLabel')}
        tabIndex={0}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 focus-visible:outline-2 focus-visible:outline-primary"
      >
        {reviews.map((r) => (
          <li key={r.id} className={`${CARD} w-4/5 max-w-80 shrink-0 snap-start`}>
            <span
              role="img"
              aria-label={t('home.reviews.starsLabel', { count: r.rating })}
              className="text-heading text-primary"
            >
              {'★'.repeat(r.rating) + '☆'.repeat(5 - r.rating)}
            </span>
            {r.comment && <p>{r.comment}</p>}
            <p className="mt-auto text-small text-muted">{`— ${r.firstName || t('home.reviews.anonymous')}`}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Prototype `#home` (CX-001): who the parlour is, Book now, timings, location and how to reach her. The hero
 * and Book now draw at once; the parlour's details come from one small read and show skeletons meanwhile (V-1).
 * The open-now badge is CX-003, offers CX-004, reviews CX-008; popular services and install are CX-002, CX-013.
 */
export function HomePage() {
  const { t } = useI18n()
  const injected = useContext(HomeStoreContext)
  const store = useMemo(() => injected ?? defaultHomeStore(), [injected])
  // undefined = loading; null = not set up yet
  const [home, setHome] = useState<ParlourHome | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    store.load().then(
      (h) => {
        if (live) setHome(h)
      },
      () => {
        if (live) setFailed(true)
      },
    )
    return () => {
      live = false
    }
  }, [store, attempt])

  const loading = home === undefined && !failed
  // On an error the real name is unknown: greet rather than show the placeholder as if it were her name.
  const name = failed ? t('home.welcome') : home?.name || FALLBACK_NAME
  const tagline = home?.tagline || t('home.taglineDefault')
  const tel = home ? telHref(home.phone) : null
  const wa = home ? whatsappHref(home.phone) : null

  return (
    <>
      {/* skeleton height in both states (two lines of the name fit), so nothing below moves when it arrives */}
      <header className="flex h-skeleton items-center">
        {loading ? (
          <div className="w-1/2">
            <Skeleton lines={1} label={t('home.loadingNameLabel')} />
          </div>
        ) : (
          <h1 className="line-clamp-2 font-heading text-heading">{name}</h1>
        )}
      </header>

      <section
        aria-labelledby="hero-title"
        className="flex flex-col gap-2 overflow-hidden rounded-sheet bg-linear-135 from-hero-from to-hero-to px-5 pt-5 text-on-hero"
      >
        <p className="truncate text-caption font-semibold uppercase">{home?.area || ' '}</p>
        <h2 id="hero-title" className="line-clamp-2 h-hero-title font-heading text-display">
          {tagline}
        </h2>
        <p>{t('home.heroText')}</p>
        <div className="flex items-end justify-between gap-3">
          <Link
            to="/menu"
            className={`${BASE_CONTROL} mb-5 border-transparent bg-on-hero text-hero-from focus-visible:outline-on-hero`}
          >
            {t('home.bookNow')}
          </Link>
          <HeroArt />
        </div>
      </section>

      {failed && (
        <ErrorState
          title={t('home.error.title')}
          message={t('common.retryHint')}
          onRetry={() => {
            setFailed(false)
            setAttempt((n) => n + 1)
          }}
        />
      )}

      {loading && <Skeleton lines={3} label={t('home.loadingDetailsLabel')} />}

      {home !== undefined && (
        <>
          {home?.blocks && <OpenBadge home={home} blocks={home.blocks} now={store.now ?? systemNow} />}
          {(tel || wa) && (
            <div className="flex flex-wrap gap-2">
              {tel && (
                <a
                  href={tel}
                  aria-label={t('home.callLabel')}
                  className={`${BASE_CONTROL} flex-1 bg-primary text-primary-ink`}
                >
                  {t('home.call')}
                </a>
              )}
              {wa && (
                <a
                  href={wa}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('home.whatsappLabel')}
                  className={`${BASE_CONTROL} flex-1 border-line bg-surface text-ink`}
                >
                  {t('home.whatsapp')}
                </a>
              )}
            </div>
          )}

          {home?.offers && <OfferCards offers={home.offers} now={store.now ?? systemNow} />}

          <CustomerReviews reviews={home?.reviews ?? []} />

          {home ? (
            <>
              <section aria-labelledby="hours-title" className={CARD}>
                <h2 id="hours-title" className="font-heading text-title">
                  {t('home.hours.title')}
                </h2>
                <Hours home={home} />
              </section>
              {home.area && (
                <section aria-labelledby="where-title" className={CARD}>
                  <h2 id="where-title" className="font-heading text-title">
                    {t('home.location.title')}
                  </h2>
                  <p>{home.area}</p>
                  <a
                    href={mapsHref(name, home.area)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="self-start font-semibold text-primary underline"
                  >
                    {t('home.location.directions')}
                    <span className="sr-only">{t('home.location.directionsHint')}</span>
                  </a>
                </section>
              )}
            </>
          ) : (
            <EmptyState title={t('home.hours.soon')} text={t('home.setup.text')} />
          )}
        </>
      )}

      {/* CX-013: prototype #home ends with the "Add to home screen" banner. */}
      <InstallBanner />
    </>
  )
}
