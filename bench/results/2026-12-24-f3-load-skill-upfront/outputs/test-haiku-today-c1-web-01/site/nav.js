(function () {
  const toggle = document.getElementById('menu-toggle');
  const menu = document.getElementById('primary-menu');
  const nav = toggle && toggle.closest('.site-nav');
  if (!toggle || !menu || !nav) return;

  const mobile = window.matchMedia('(max-width: 767px)');

  function isOpen() {
    return toggle.getAttribute('aria-expanded') === 'true';
  }

  function setOpen(open, options) {
    menu.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (!open && options && options.returnFocus) toggle.focus();
  }

  toggle.addEventListener('click', () => setOpen(!isOpen()));

  // Escape closes the menu and returns focus to the toggle
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) setOpen(false, { returnFocus: true });
  });

  // Close when keyboard focus moves out of the nav (e.g. Tab past the last link)
  nav.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !nav.contains(e.relatedTarget)) setOpen(false);
  });

  // Close after choosing a link (in-page anchors)
  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) setOpen(false);
  });

  // Reset state when the viewport grows to desktop
  mobile.addEventListener('change', (e) => {
    if (!e.matches) setOpen(false);
  });
})();
