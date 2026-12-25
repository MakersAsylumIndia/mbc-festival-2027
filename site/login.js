/* =====================================================================
   The "Log in / My pass" button in the page header. Add a button with
   data-login and load this file.

   Logging in happens on pass.html (email + 6-digit code, no password):
   pass holders see their QR code there, buyers see their booking.
   This file only styles the button and sends people to that page.
   The session itself is an HttpOnly cookie the browser can't read, so
   pass.html leaves a hint (mbc-user) to show "My pass" instead of "Log in".
   ===================================================================== */
(function () {
  var css = document.createElement('style');
  css.textContent =
    '.lg{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 14px;border:2px solid var(--ink);border-radius:4px;background:var(--pg,var(--card));color:var(--ink);cursor:pointer;font:600 16px/1 "Schibsted Grotesk",system-ui,sans-serif;white-space:nowrap;text-decoration:none}' +
    '.lg .ic{width:18px;height:18px}' +
    '.lg.in{background:var(--y);color:#17150f}' +
    '@media (hover:hover){.lg:hover{background:var(--cream)}.lg.in:hover{background:var(--y)}}' +
    /* icon only where the header is tight: phones, and mid-size screens where the full menu still shows */
    '@media (max-width:760px){.top .lg{width:44px;padding:0;justify-content:center}.top .lg span{display:none}}';
  document.head.appendChild(css);

  var on = false;
  try { on = !!localStorage.getItem('mbc-user'); } catch (e) {}
  document.querySelectorAll('[data-login]').forEach(function (b) {
    if (!b.classList.contains('lg')) return;
    b.classList.toggle('in', on);
    var s = b.querySelector('span'); if (s) s.textContent = on ? 'My pass' : 'Log in';
    b.setAttribute('aria-label', on ? 'My pass' : 'Log in');
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-login]'); if (!b) return;
    e.preventDefault(); location.href = 'pass.html';
  });
})();
