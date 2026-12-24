import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { NAV_LINKS } from '../data/site';
import './SiteHeader.css';

/**
 * Site header. Inline nav on tablet+; collapses into a disclosure "Menu" button on mobile.
 * Escape closes the menu and returns focus to the toggle.
 */
export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const navId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) toggleRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      close(true);
    }
  };

  return (
    <header className="site-header" onKeyDown={handleKeyDown}>
      <div className="site-header__inner">
        <Link to="/" className="site-header__logo" aria-label="Acme home">
          Acme
        </Link>

        <button
          ref={toggleRef}
          type="button"
          className="site-header__toggle"
          aria-expanded={open}
          aria-controls={navId}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="site-header__toggle-label">{open ? 'Close menu' : 'Menu'}</span>
        </button>

        <nav
          id={navId}
          aria-label="Primary"
          className={`site-header__nav${open ? ' is-open' : ''}`}
        >
          <ul className="site-header__list">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="site-header__link" onClick={() => close(false)}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <a href="#plans" className="button button--primary site-header__cta" onClick={() => close(false)}>
            Start free
          </a>
        </nav>
      </div>
    </header>
  );
}
