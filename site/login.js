/* =====================================================================
   The "LOG IN / MY PASS" button in the page header. Add a button with
   data-login and load this file.

   Logging in happens on pass.html (email + 6-digit code, no password):
   pass holders see their QR code there, buyers see their booking.
   This file only styles the button and sends people to that page.
   The session itself is an HttpOnly cookie the browser can't read, so
   pass.html leaves a hint (mbc-user) to show "MY PASS" instead of "LOG IN".
   ===================================================================== */
(function () {
  var css = document.createElement('style');
  css.textContent =
    '.lg{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 12px;border:2px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;font:700 12px/1 "JetBrains Mono",monospace;letter-spacing:.05em;white-space:nowrap;text-decoration:none;transition:transform .15s,box-shadow .15s}' +
    '.lg .ic{width:18px;height:18px}' +
    '.lg.in{background:var(--y);color:#0D0D12;border-color:#0D0D12}' +
    '@media (hover:hover){.lg:hover{transform:translate(-2px,-2px);box-shadow:4px 4px 0 var(--sh)}}' +
    /* icon only where the header is tight: phones, and mid-size screens where the full menu still shows */
    '@media (max-width:600px),(min-width:1001px) and (max-width:1240px){.top .lg{width:40px;padding:0;justify-content:center}.top .lg span{display:none}}';
  document.head.appendChild(css);

  var on = false;
  try { on = !!localStorage.getItem('mbc-user'); } catch (e) {}
  document.querySelectorAll('[data-login]').forEach(function (b) {
    if (!b.classList.contains('lg')) return;
    b.classList.toggle('in', on);
    var s = b.querySelector('span'); if (s) s.textContent = on ? 'MY PASS' : 'LOG IN';
    b.setAttribute('aria-label', on ? 'My pass' : 'Log in');
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-login]'); if (!b) return;
    e.preventDefault(); location.href = 'pass.html';
  });
})();
