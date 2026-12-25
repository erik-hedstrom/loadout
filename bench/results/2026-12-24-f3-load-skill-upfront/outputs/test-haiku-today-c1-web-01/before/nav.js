const toggle = document.getElementById('menu-toggle');
const links = document.getElementById('nav-links');

// Toggles a class that has no CSS rule, so nothing visible happens.
toggle.addEventListener('click', () => {
  links.classList.toggle('open');
});
