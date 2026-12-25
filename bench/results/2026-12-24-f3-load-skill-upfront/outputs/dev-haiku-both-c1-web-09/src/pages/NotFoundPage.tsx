import { Link } from 'react-router-dom';
import { buttonClassName } from '../components/Button/Button';

/** Shown for any unmatched route. */
export function NotFoundPage() {
  return (
    <section className="container page-section">
      <h1>Page not found</h1>
      <p className="page-section__lead">The page you were looking for doesn’t exist or has moved.</p>
      <Link className={buttonClassName('primary')} to="/">
        Back to home
      </Link>
    </section>
  );
}
