(function () {
  var opener = document.getElementById('open-signup');
  var backdrop = document.getElementById('signup-backdrop');
  var modal = document.getElementById('signup-modal');
  var closeControl = document.getElementById('signup-close');

  function isOpen() {
    return backdrop.classList.contains('is-open');
  }

  function open() {
    backdrop.classList.add('is-open');
    document.body.classList.add('modal-open');
    modal.querySelector('input').focus();
  }

  function close() {
    backdrop.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    opener.focus();
  }

  opener.addEventListener('click', open);
  closeControl.addEventListener('click', close);

  // Click on the backdrop itself (not on the dialog) dismisses.
  backdrop.addEventListener('click', function (event) {
    if (event.target === backdrop) close();
  });

  // Escape works wherever focus is, including <body> after clicking dialog content.
  document.addEventListener('keydown', function (event) {
    if (!isOpen()) return;
    if (event.key === 'Escape' || event.key === 'Esc') close();
  });
})();
