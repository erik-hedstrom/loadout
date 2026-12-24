import { Route, Routes } from 'react-router-dom';
import { SiteHeader } from './components/SiteHeader/SiteHeader';
import { AboutPage } from './pages/AboutPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import './pages/pages.css';
import './styles/footer.css';

export default function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <footer className="site-footer">
        <div className="container site-footer__inner">
          <p>© 2026 Studio Week</p>
        </div>
      </footer>
    </>
  );
}
