// Signup modal: open/close, Escape, backdrop dismissal, focus management, scroll lock.
(function () {
  const modal = document.getElementById('signup-modal');
  const panel = modal.querySelector('.modal__panel');
  const backdrop = modal.querySelector('.modal__backdrop');
  const closeBtn = modal.querySelector('.modal__close');
  const openBtn = document.getElementById('open-signup');

  let lastFocused = null;
  let previousOverflow = '';

  function isOpen() {
    return !modal.hidden;
  }

  function focusableElements() {
    return Array.from(
      panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
    ).filter(function (el) {
      return !el.disabled && el.getClientRects().length > 0;
    });
  }

  function open() {
    if (isOpen()) return;
    lastFocused = document.activeElement;
    previousOverflow = document.body.style.overflow;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    const first = focusableElements()[0];
    if (first) first.focus();
  }

  function close() {
    if (!isOpen()) return;
    modal.hidden = true;
    document.body.style.overflow = previousOverflow;
    if (lastFocused && lastFocused.isConnected) {
      lastFocused.focus();
    }
    lastFocused = null;
  }

  function trapTab(e) {
    const items = focusableElements();
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    const inside = panel.contains(active);

    if (e.shiftKey && (!inside || active === first)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (!inside || active === last)) {
      e.preventDefault();
      first.focus();
    }
  }

  // Document-level listener so Escape works wherever focus is while the modal is open.
  document.addEventListener('keydown', function (e) {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      trapTab(e);
    }
  });

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
})();
