import { useI18n } from '../i18n/useI18n'
import { Button } from '../ui'

/** What the person sees when something breaks: what happened, Try again, and a way home. */
export function ErrorPanel({ onRetry, homeHref = '/' }: { onRetry: () => void; homeHref?: string }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-card bg-danger-soft p-4 text-danger">
      <h1 className="font-heading text-heading">{t('error.title')}</h1>
      <p>{t('error.body')}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onRetry}>
          {t('common.retry')}
        </Button>
        <a
          href={homeHref}
          className="min-h-tap inline-flex items-center rounded-round px-5 font-semibold text-primary"
        >
          {t('common.goHome')}
        </a>
      </div>
    </div>
  )
}
