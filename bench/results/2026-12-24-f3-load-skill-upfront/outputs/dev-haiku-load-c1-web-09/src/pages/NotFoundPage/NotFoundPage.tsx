import { Link } from 'react-router-dom';
import styles from './NotFoundPage.module.css';

/** Shown for unknown routes. Gives a clear way back to the pricing page. */
export function NotFoundPage() {
  return (
    <section className={styles.page} aria-labelledby="not-found-title">
      <h1 id="not-found-title" className={styles.title}>
        Page not found
      </h1>
      <p className={styles.text}>The page you were looking for does not exist.</p>
      <Link to="/" className={styles.link}>
        Back to pricing
      </Link>
    </section>
  );
}
