import { Route, Routes } from 'react-router-dom';
import { SiteHeader } from './components/SiteHeader/SiteHeader';
import { PricingPage } from './pages/PricingPage/PricingPage';
import { NotFoundPage } from './pages/NotFoundPage/NotFoundPage';

/**
 * Application shell. The skip link is the first focusable element so keyboard
 * users can bypass the header. `#main` is the skip-link target and is
 * focusable programmatically (tabIndex -1) so focus moves into the content.
 */
export function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<PricingPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </>
  );
}
