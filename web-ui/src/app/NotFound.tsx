import { Link, useLocation } from 'react-router'
import { useI18n } from '../i18n/useI18n'

/** Prototype `#not-found`. In the owner area "Go home" leads to the owner's Today screen. */
export function NotFound() {
  const { t } = useI18n()
  const owner = useLocation().pathname.startsWith('/owner')
  return (
    <section className="flex flex-col items-center gap-3 py-6 text-center">
      <p className="font-heading text-display text-muted" aria-hidden="true">
        404
      </p>
      <h1 className="font-heading text-heading">{t('error.notFound.title')}</h1>
      <p className="text-muted">{t('error.notFound.text')}</p>
      <Link
        to={owner ? '/owner' : '/'}
        className="min-h-tap inline-flex items-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
      >
        {t('common.goHome')}
      </Link>
    </section>
  )
}
