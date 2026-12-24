import { Link, Route, Routes } from 'react-router-dom';
import PricingPage from './pages/PricingPage';
import SiteHeader from './components/SiteHeader';
import SiteFooter from './components/SiteFooter';

function NotFoundPage() {
  return (
    <main id="main" className="page-main">
      <h1>Page not found</h1>
      <p>
        <Link to="/">Back to pricing</Link>
      </p>
    </main>
  );
}

/** Application shell: skip link, header, routed content, footer. */
export default function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <SiteHeader />
      <Routes>
        <Route path="/" element={<PricingPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <SiteFooter />
    </>
  );
}
