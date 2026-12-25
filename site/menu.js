/* The header's phone menu, and the light/dark line inside it. Used with theme.css by every page but the home page. */
(function () {
  var b = document.getElementById('menu'), n = document.getElementById('links'); if (!b || !n) return;
  function set(on) { n.classList.toggle('open', on); b.setAttribute('aria-expanded', on); b.setAttribute('aria-label', on ? 'Close menu' : 'Open menu'); }
  b.addEventListener('click', function () { set(!n.classList.contains('open')); });
  n.addEventListener('click', function (e) {
    if (e.target.closest('[data-theme-switch]')) { document.getElementById('theme').click(); return; }
    if (e.target.closest('a')) set(false);
  });
  document.addEventListener('click', function (e) { if (!e.target.closest('.top')) set(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && n.classList.contains('open')) { set(false); b.focus(); } });
})();
