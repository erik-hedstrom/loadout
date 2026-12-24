// ORIGINAL (buggy) version, kept for reproduction.
// Close control and backdrop rely on document-level delegation.
(function () {
  var backdrop = document.getElementById('signup-backdrop');
  var opener = null;

  function open(trigger) {
    opener = trigger;
    document.body.style.overflow = 'hidden';
    backdrop.hidden = false;
    backdrop.querySelector('input').focus();
  }

  function close() {
    backdrop.hidden = true;
    document.body.style.overflow = '';
    if (opener) opener.focus();
  }

  document.addEventListener('click', function (e) {
    var openBtn = e.target.closest('[data-open-signup]');
    if (openBtn) return open(openBtn);
    if (e.target.closest('.modal-close') || e.target === backdrop) close();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !backdrop.hidden) close();
  });
})();
