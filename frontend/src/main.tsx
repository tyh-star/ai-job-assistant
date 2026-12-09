import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { AuthProvider } from './auth/AuthContext.tsx'
import './i18n.ts'
import './index.css'

// Only the static demo build (VITE_DEMO=true) loads the banner; production drops it.
const DemoBanner =
  import.meta.env.VITE_DEMO === 'true'
    ? lazy(() => import('./demo/DemoBanner').then((module) => ({ default: module.DemoBanner })))
    : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* BASE_URL is "/" in production and the repository sub-path on GitHub Pages. */}
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      {DemoBanner ? (
        <Suspense fallback={null}>
          <DemoBanner />
        </Suspense>
      ) : null}
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
