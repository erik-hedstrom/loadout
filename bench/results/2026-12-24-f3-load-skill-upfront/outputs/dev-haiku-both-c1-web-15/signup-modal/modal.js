// Signup modal. Dismissal listeners are attached directly to the close
// button and the backdrop, not delegated from document. iOS Safari only
// dispatches click to elements that have their own click handler (or
// cursor: pointer), so document-level delegation silently drops taps there.
(function () {
  var backdrop = document.getElementById('signup-backdrop');
  var dialog = backdrop.querySelector('[role="dialog"]');
  var closeBtn = dialog.querySelector('.modal-close');
  var openers = document.querySelectorAll('[data-open-signup]');
  var opener = null;
  var previousOverflow = '';

  function open(trigger) {
    opener = trigger;
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    backdrop.hidden = false;
    dialog.querySelector('input').focus();
  }

  function close() {
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    document.body.style.overflow = previousOverflow;
    if (opener) opener.focus();
    opener = null;
  }

  for (var i = 0; i < openers.length; i++) {
    openers[i].addEventListener('click', function (e) {
      open(e.currentTarget);
    });
  }

  closeBtn.addEventListener('click', close);

  backdrop.addEventListener('click', function (e) {
    if (e.target === backdrop) close();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });
})();
