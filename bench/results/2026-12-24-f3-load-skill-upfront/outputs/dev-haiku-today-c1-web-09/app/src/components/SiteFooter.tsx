import './SiteFooter.css';

/** Site footer. Stacks on mobile, row layout on tablet and up. */
export default function SiteFooter() {
  return (
    <footer className="site-footer" id="contact">
      <div className="site-footer__inner">
        <p className="site-footer__copy">© 2026 Acme, Inc.</p>
        <nav aria-label="Footer">
          <ul className="site-footer__list">
            <li>
              <a href="#docs" className="site-footer__link">
                Documentation
              </a>
            </li>
            <li>
              <a href="#privacy" className="site-footer__link">
                Privacy
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
