import { Link, NavLink } from 'react-router-dom';
import styles from './SiteHeader.module.css';

/**
 * Site header with brand link and primary navigation.
 * NavLink sets aria-current="page" on the active route automatically.
 */
export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand}>
          Sample Product
        </Link>
        <nav aria-label="Primary">
          <ul className={styles.navList} role="list">
            <li>
              <NavLink to="/" end className={styles.navLink}>
                Pricing
              </NavLink>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
