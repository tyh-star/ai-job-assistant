import { useTranslation } from 'react-i18next'
import { DEMO_EMAIL, DEMO_PASSWORD } from './demoData'
import { resetDemoData } from './demoAdapter'

/** Shown on every page of the static demo build, so nobody mistakes it for the live service. */
export function DemoBanner() {
  const { t } = useTranslation()

  function onReset() {
    resetDemoData()
    window.location.assign(import.meta.env.BASE_URL)
  }

  return (
    // relative z-[1]: the dashboard's decorative background would otherwise paint over it.
    // Kept below the sticky site header (z-40) so the header still slides over it on scroll.
    <div role="note" className="relative z-[1] bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
      <span>{t('demo.notice')}</span>{' '}
      <strong className="font-semibold">{t('demo.signIn', { email: DEMO_EMAIL, password: DEMO_PASSWORD })}</strong>{' '}
      <a className="underline" href="https://github.com/tyh-star/ai-job-assistant" target="_blank" rel="noreferrer">
        {t('demo.source')}
      </a>{' '}
      <button type="button" className="underline" onClick={onReset}>
        {t('demo.reset')}
      </button>
    </div>
  )
}
