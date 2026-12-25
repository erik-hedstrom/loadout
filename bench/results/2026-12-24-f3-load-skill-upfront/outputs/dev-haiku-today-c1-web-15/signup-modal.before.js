// BEFORE: original implementation, kept verbatim for the reproduction and diff.
(function () {
  const modal = document.getElementById('signup-modal');
  const backdrop = modal.querySelector('.modal__backdrop');
  const closeBtn = modal.querySelector('.modal__close');
  const openBtn = document.getElementById('open-signup');

  function open() {
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function close() {
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  // Escape only works while focus happens to be inside the modal,
  // and open() never moves focus there.
  modal.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });
})();
