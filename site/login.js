/* =====================================================================
   Log in with email + 6-digit code, no password. Used by every page:
   add a button with data-login and load this file.

   Who can log in (only orders that include a Resident pass):
   - the BUYER (the email in "Your details"): sees the whole order and
     can fix each ticket's email and phone, e.g. a typo.
   - a RESIDENT (the email on a resident card): sees their own pass.
   Tickets aren't transferable, so names and dates of birth are locked
   for everyone, and residents can't hand their pass to someone else.
   Day-pass-only buyers can't log in.

   Not live yet (AUTH.live = false): no email is sent, the preview code
   is 123456, and the order shown after login is sample data. To go
   live (later), add Netlify Functions:
   - send-otp: if the email is a buyer or resident on a Residency order,
     makes a 6-digit code, stores a hash with a 10-minute expiry and
     emails it. Always answers the same way, so nobody can test which
     emails have tickets.
   - verify-otp: checks the code (5 tries max), sets a secure HttpOnly
     session cookie, returns { role, order }.
   - update-ticket: only for the buyer of that order; only email and
     phone can change. Emails both the old and new address.
   - logout.
   Then set live: true.
   ===================================================================== */(function () {
  var AUTH = {
    live: false,
    sendUrl: '/.netlify/functions/send-otp',
    verifyUrl: '/.netlify/functions/verify-otp',
    logoutUrl: '/.netlify/functions/logout',
    updateUrl: '/.netlify/functions/update-ticket',
    previewCode: '123456',
    resendAfter: 30
  };
  var KEY = 'mbc-user';
  function getUser() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function setUser(u) { try { u ? localStorage.setItem(KEY, JSON.stringify(u)) : localStorage.removeItem(KEY); } catch (e) {} }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  /* ---------- styles (use the page's colour tokens) ---------- */
  var css = document.createElement('style');
  css.textContent =
    '.lg{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 12px;border:2px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;font:700 12px/1 "JetBrains Mono",monospace;letter-spacing:.05em;white-space:nowrap;transition:transform .15s,box-shadow .15s}' +
    '.lg .ic{width:18px;height:18px}' +
    '.lg.in{background:var(--y);color:#0D0D12;border-color:#0D0D12}' +
    '@media (hover:hover){.lg:hover{transform:translate(-2px,-2px);box-shadow:4px 4px 0 var(--sh)}}' +
    /* icon only where the header is tight: phones, and mid-size screens where the full menu still shows */
    '@media (max-width:600px),(min-width:1001px) and (max-width:1240px){.top .lg{width:40px;padding:0;justify-content:center}.top .lg span{display:none}}' +
    '.ld{border:2px solid var(--line);background:var(--card);color:var(--ink);padding:0;width:min(440px,calc(100vw - 32px));box-shadow:10px 10px 0 var(--y)}' +
    '.ld::backdrop{background:rgba(13,13,18,.6)}' +
    '.ld-in{padding:26px;position:relative}' +
    '.ld .x{position:absolute;top:12px;right:12px;width:36px;height:36px;display:grid;place-items:center;border:2px solid var(--line);background:var(--card);cursor:pointer;color:var(--ink)}' +
    '.ld .x .ic{width:18px;height:18px}' +
    '.ld h2{margin:12px 0 8px;font:800 22px/1.15 Unbounded,sans-serif;padding-right:40px}' +
    '.ld p{margin:0 0 16px;color:var(--ink2);font-size:14.5px;line-height:1.5}' +
    '.ld p b{color:var(--ink)}' +
    '.ld label{display:block;margin-bottom:6px;font:700 11px/1.2 "JetBrains Mono",monospace;letter-spacing:.05em}' +
    '.ld .em{width:100%;padding:12px;border:2px solid var(--line);background:var(--bg);color:var(--ink);font:400 16px/1.3 Inter,sans-serif;border-radius:0;outline:none}' +
    '.ld .em:focus,.ld .otp input:focus{box-shadow:4px 4px 0 var(--y)}' +
    '.ld .bad{border-color:var(--err,#C4102C)!important;box-shadow:4px 4px 0 var(--err,#C4102C)!important}' +
    '.ld .otp{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-bottom:6px}' +
    '.ld .otp input{width:100%;aspect-ratio:1/1.15;text-align:center;border:2px solid var(--line);background:var(--bg);color:var(--ink);font:800 22px/1 Unbounded,sans-serif;border-radius:0;outline:none;padding:0}' +
    '.ld .msg{min-height:18px;margin:8px 0 14px;font:500 12.5px/1.4 Inter,sans-serif;color:var(--err,#C4102C)}' +
    '.ld .msg.ok{color:var(--ink2)}' +
    '.ld .go{width:100%}' +
    '.ld .row2{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:16px;font:400 12px "JetBrains Mono",monospace;letter-spacing:.04em}' +
    '.ld .lnk{background:none;border:0;padding:0;cursor:pointer;color:var(--ink);text-decoration:underline;text-decoration-color:var(--y);text-decoration-thickness:2px;text-underline-offset:3px;font:inherit}' +
    '.ld .lnk:disabled{color:var(--ink2);text-decoration:none;cursor:default}' +
    '.ld .note{margin:16px 0 0;padding:10px 12px;border:2px dashed var(--line);font:400 12px/1.45 "JetBrains Mono",monospace;color:var(--ink2)}' +
    '.ld.wide{width:min(640px,calc(100vw - 32px))}' +
    '.ld .tks{list-style:none;margin:0 0 16px;padding:0;display:flex;flex-direction:column;gap:12px;max-height:min(52vh,460px);overflow:auto}' +
    '.ld .tkt{border:2px solid var(--line);padding:14px;background:var(--bg)}' +
    '.ld .tkt-h{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap}' +
    '.ld .tkt-h b{font:800 15px/1.2 Unbounded,sans-serif}' +
    '.ld .tkt-h .chip{font-size:10px}' +
    '.ld .tkt dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:10px 0 0;font-size:13.5px}' +
    '.ld .tkt dt{font:700 10.5px/1.6 "JetBrains Mono",monospace;letter-spacing:.05em;color:var(--ink2)}' +
    '.ld .tkt dd{margin:0;word-break:break-word}' +
    '.ld .tkt .lockd{color:var(--ink2)}' +
    '.ld .tkt .ed{display:grid;gap:8px;margin-top:10px}' +
    '.ld .tkt .ed input{width:100%;padding:10px;border:2px solid var(--line);background:var(--card);color:var(--ink);font:400 15px Inter,sans-serif;border-radius:0;outline:none}' +
    '.ld .tkt .ed input:focus{box-shadow:4px 4px 0 var(--y)}' +
    '.ld .tkt .acts{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px}' +
    '.ld .tkt .btn.sm{padding:8px 12px;font-size:11px;box-shadow:2px 2px 0 var(--sh)}' +
    '.ld .tkt .done{font:400 12px/1.4 "JetBrains Mono",monospace;color:var(--ink2)}' +
    '.ld .rule{margin:0 0 16px;padding:10px 12px;background:var(--bg2);border-left:4px solid var(--rd);font-size:13px;line-height:1.45;color:var(--ink2)}' +
    '.ld [hidden]{display:none!important}';
  document.head.appendChild(css);

  /* ---------- dialog ---------- */
  var ICON_X = '<svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  var d = document.createElement('dialog');
  d.className = 'ld'; d.setAttribute('aria-labelledby', 'ldH');
  d.innerHTML = '<div class="ld-in">' +
    '<button class="x" type="button" data-x aria-label="Close">' + ICON_X + '</button>' +
    /* step 1: email */
    '<form data-s="email" novalidate>' +
      '<span class="chip y">RESIDENTS</span><h2 id="ldH">Log in</h2>' +
      '<p>For residents and the people who booked a Resident pass. Enter your email and we\'ll send you a 6-digit code. No password needed.</p>' +
      '<label for="ldEmail">EMAIL</label><input class="em" id="ldEmail" type="email" autocomplete="email" inputmode="email" required>' +
      '<p class="msg" data-m="email" aria-live="polite"></p>' +
      '<button class="btn y go" type="submit">SEND CODE</button>' +
    '</form>' +
    /* step 2: code */
    '<form data-s="code" novalidate hidden>' +
      '<span class="chip y">CHECK YOUR EMAIL</span><h2>Enter your code</h2>' +
      '<p data-sent></p>' +
      '<label id="ldCodeL">6-DIGIT CODE</label>' +
      '<div class="otp" role="group" aria-labelledby="ldCodeL">' +
        [0, 1, 2, 3, 4, 5].map(function (i) { return '<input inputmode="numeric" maxlength="1" autocomplete="' + (i ? 'off' : 'one-time-code') + '" aria-label="Digit ' + (i + 1) + '">'; }).join('') +
      '</div>' +
      '<p class="msg" data-m="code" aria-live="polite"></p>' +
      '<button class="btn y go" type="submit">LOG IN</button>' +
      '<div class="row2"><button class="lnk" type="button" data-resend disabled>RESEND CODE</button><button class="lnk" type="button" data-back>USE A DIFFERENT EMAIL</button></div>' +
      (AUTH.live ? '' : '<p class="note">PREVIEW: logins aren\'t live yet, so no email is sent. Use the code ' + AUTH.previewCode + '.</p>') +
    '</form>' +
    /* signed in */
    '<div data-s="me" hidden>' +
      '<span class="chip y" data-role>RESIDENT</span><h2 data-hi>Your pass</h2>' +
      '<p data-who></p>' +
      '<p class="rule">Tickets can\'t be transferred to someone else, so names and dates of birth can\'t be changed. If a name is spelt wrong, write to us.</p>' +
      '<ul class="tks" data-tks></ul>' +
      '<button class="btn go" type="button" data-out>LOG OUT</button>' +
      (AUTH.live ? '' : '<p class="note">PREVIEW: this is a sample order. <button class="lnk" type="button" data-flip></button></p>') +
    '</div>' +  '</div>';
  document.body.appendChild(d);

  var q = function (s) { return d.querySelector(s); };
  var fEmail = q('[data-s=email]'), fCode = q('[data-s=code]'), pMe = q('[data-s=me]');
  var email = q('#ldEmail'), boxes = Array.prototype.slice.call(d.querySelectorAll('.otp input'));
  var mEmail = q('[data-m=email]'), mCode = q('[data-m=code]'), resend = q('[data-resend]');
  var current = '', timer = null;

  function show(step) {
    if (step !== 'me') d.classList.remove('wide');
    fEmail.hidden = step !== 'email'; fCode.hidden = step !== 'code'; pMe.hidden = step !== 'me';
  }
  function busy(form, on, label) { var b = form.querySelector('.go'); b.disabled = on; if (label) b.textContent = label; }
  function startTimer() {
    var n = AUTH.resendAfter; clearInterval(timer); resend.disabled = true;
    resend.textContent = 'RESEND CODE IN ' + n + 'S';
    timer = setInterval(function () {
      n--; if (n > 0) { resend.textContent = 'RESEND CODE IN ' + n + 'S'; return; }
      clearInterval(timer); resend.disabled = false; resend.textContent = 'RESEND CODE';
    }, 1000);
  }
  function validEmail(v) { return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/.test(v); }

  function sendCode() {
    var v = email.value.trim();
    if (!validEmail(v)) { mEmail.textContent = v ? 'Enter a valid email, like name@example.com.' : 'Enter your email.'; email.classList.add('bad'); email.focus(); return; }
    email.classList.remove('bad'); mEmail.textContent = '';
    busy(fEmail, true, 'SENDING…');
    var p = AUTH.live ? post(AUTH.sendUrl, { email: v }) : new Promise(function (ok) { setTimeout(function () { ok({ ok: true }); }, 400); });
    p.then(function (r) {
      busy(fEmail, false, 'SEND CODE');
      if (r && r.ok === false && r.message) { mEmail.textContent = r.message; return; }   /* e.g. too many requests */
      current = v;
      /* same message whether or not the email has a ticket, so emails can't be checked one by one */
      q('[data-sent]').innerHTML = 'If <b>' + esc(v) + '</b> is on a Residency booking, a 6-digit code is on its way. It works for 10 minutes. Check spam if it doesn\'t arrive.';
      boxes.forEach(function (b) { b.value = ''; b.classList.remove('bad'); });
      mCode.textContent = ''; show('code'); startTimer(); boxes[0].focus();
    }).catch(function () { busy(fEmail, false, 'SEND CODE'); mEmail.textContent = 'Couldn\'t send the code. Check your connection and try again.'; });
  }
  function verify() {
    var code = boxes.map(function (b) { return b.value; }).join('');
    if (!/^\d{6}$/.test(code)) { mCode.textContent = 'Enter all 6 digits.'; boxes.forEach(function (b) { b.classList.toggle('bad', !b.value); }); (boxes.filter(function (b) { return !b.value; })[0] || boxes[0]).focus(); return; }
    busy(fCode, true, 'CHECKING…');
    var p = AUTH.live ? post(AUTH.verifyUrl, { email: current, code: code })
      : new Promise(function (ok) { setTimeout(function () { ok(code === AUTH.previewCode ? { ok: true, name: '' } : { ok: false, message: 'That code isn\'t right. Check the email and try again.' }); }, 400); });
    p.then(function (r) {
      busy(fCode, false, 'LOG IN');
      if (!r || !r.ok) { mCode.textContent = (r && r.message) || 'That code isn\'t right.'; boxes.forEach(function (b) { b.classList.add('bad'); }); boxes[0].select(); return; }
      setUser({ email: current, name: r.name || '', role: r.role || null, order: r.order || null }); clearInterval(timer); paint(); openMe();
    }).catch(function () { busy(fCode, false, 'LOG IN'); mCode.textContent = 'Couldn\'t check the code. Try again.'; });
  }
  /* sample order used until logins are live */
  function sampleOrder(email, role) {
    var me = role === 'buyer' ? 'asha.rao@example.com' : email;
    return { id: 'MBC-0142', buyer: role === 'buyer' ? email : 'meera.k@example.com', tickets: [
      { kind: 'Resident', name: 'Asha Rao', dob: '1991-08-14', email: me, phone: '+91 98200 11223', exp: 'Experiment 02 · Textiles + soft circuits', meal: true, stay: false },
      { kind: 'Resident', name: 'Dev Rao', dob: '1988-02-02', email: 'dev.rao@example.com', phone: '+91 98200 44556', exp: 'Experiment 04 · Kinetic machines', meal: true, stay: true },
      { kind: 'Child', name: 'Kabir Rao', dob: '2017-05-20', meal: true, stay: true }
    ] };
  }
  function fmtDate(d) { var p = String(d).split('-'); var m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return p.length === 3 ? +p[2] + ' ' + m[+p[1] - 1] + ' ' + p[0] : d; }
  function addons(t) { var a = []; if (t.meal) a.push('Meal pass'); if (t.stay) a.push('Founder bed'); return a.join(' + ') || 'None'; }

  function openMe() {
    var u = getUser(); if (!u) return;
    if (!u.order) { u.role = u.role || 'buyer'; u.order = sampleOrder(u.email, u.role); setUser(u); }
    var buyer = u.role === 'buyer', o = u.order;
    q('[data-role]').textContent = buyer ? 'BUYER · ORDER ' + o.id : 'RESIDENT';
    q('[data-hi]').textContent = buyer ? 'Your order' : 'Your pass';
    q('[data-who]').innerHTML = 'Logged in as <b>' + esc(u.email) + '</b>. ' +
      (buyer ? 'You can fix the email or phone on any ticket, for example a typo. We\'ll email both the old and the new address.'
             : 'Booked by ' + esc(o.buyer) + '. To fix your email or phone, ask them or write to us.');
    /* a resident sees only their own ticket */
    var list = buyer ? o.tickets : o.tickets.filter(function (t) { return t.email === u.email; });
    q('[data-tks]').innerHTML = list.map(function (t) {
      var i = o.tickets.indexOf(t), res = t.kind === 'Resident';
      return '<li class="tkt" data-t="' + i + '"><div class="tkt-h"><b>' + esc(t.name) + '</b><span class="chip' + (res ? '' : ' y') + '">' + (res ? 'RESIDENT PASS' : 'CHILD · FREE') + '</span></div><dl>' +
        '<dt>NAME</dt><dd class="lockd">' + esc(t.name) + ' · locked</dd>' +
        '<dt>BORN</dt><dd class="lockd">' + fmtDate(t.dob) + ' · locked</dd>' +
        (res ? '<dt>EMAIL</dt><dd data-show="email">' + esc(t.email) + '</dd><dt>PHONE</dt><dd data-show="phone">' + esc(t.phone) + '</dd><dt>STUDIO</dt><dd>' + esc(t.exp) + '</dd>'
             : '') +
        '<dt>ADD-ONS</dt><dd>' + addons(t) + '</dd></dl>' +
        (buyer && res ? '<div class="acts"><button class="btn sm" type="button" data-edit>EDIT EMAIL / PHONE</button><span class="done" aria-live="polite"></span></div>' : '') +
        '</li>';
    }).join('');
    var flip = q('[data-flip]'); if (flip) flip.textContent = buyer ? 'See what a resident sees' : 'See what the buyer sees';
    d.classList.add('wide');
    show('me');
  }

  /* buyer edits a ticket's email / phone */
  q('[data-tks]').addEventListener('click', function (e) {
    var li = e.target.closest('[data-t]'); if (!li) return;
    var u = getUser(), t = u.order.tickets[+li.dataset.t];
    if (e.target.closest('[data-edit]')) {
      var acts = li.querySelector('.acts');
      acts.outerHTML = '<div class="ed"><label>EMAIL</label><input type="email" data-in="email" value="' + esc(t.email) + '">' +
        '<label>PHONE (WITH COUNTRY CODE)</label><input type="tel" data-in="phone" value="' + esc(t.phone) + '">' +
        '<p class="msg" data-em aria-live="polite"></p>' +
        '<div class="acts"><button class="btn y sm" type="button" data-save>SAVE</button><button class="lnk" type="button" data-cancel>CANCEL</button></div></div>';
      li.querySelector('[data-in=email]').focus();
      return;
    }
    if (e.target.closest('[data-cancel]')) { openMe(); return; }
    if (e.target.closest('[data-save]')) {
      var em = li.querySelector('[data-in=email]'), ph = li.querySelector('[data-in=phone]'), msg = li.querySelector('[data-em]');
      var ev = em.value.trim(), pv = ph.value.trim();
      em.classList.toggle('bad', !validEmail(ev)); ph.classList.toggle('bad', !/^\+\d{1,4}[\d\s-]{6,16}$/.test(pv));
      if (!validEmail(ev)) { msg.textContent = 'Enter a valid email, like name@example.com.'; em.focus(); return; }
      if (!/^\+\d{1,4}[\d\s-]{6,16}$/.test(pv)) { msg.textContent = 'Enter the phone with its country code, like +91 98765 43210.'; ph.focus(); return; }
      var before = t.email;
      var p = AUTH.live ? post(AUTH.updateUrl, { order: u.order.id, ticket: +li.dataset.t, email: ev, phone: pv }) : Promise.resolve({ ok: true });
      p.then(function (r) {
        if (!r || !r.ok) { msg.textContent = (r && r.message) || 'Couldn\'t save. Try again.'; return; }
        t.email = ev; t.phone = pv; setUser(u); openMe();
        var done = q('[data-t="' + li.dataset.t + '"] .done');
        if (done) done.textContent = ev !== before ? 'Saved. We\'ve emailed ' + before + ' and ' + ev + '.' : 'Saved.';
      });
    }
  });
  var flipBtn = q('[data-flip]');
  if (flipBtn) flipBtn.addEventListener('click', function () { var u = getUser(); u.role = u.role === 'buyer' ? 'resident' : 'buyer'; u.order = null; setUser(u); openMe(); });
  /* code boxes: type, paste, backspace, arrows */
  boxes.forEach(function (b, i) {
    b.addEventListener('input', function () {
      var v = b.value.replace(/\D/g, '');
      if (v.length > 1) { fill(v, i); return; }
      b.value = v; b.classList.remove('bad'); mCode.textContent = '';
      if (v && i < 5) boxes[i + 1].focus();
      if (v && i === 5 && boxes.every(function (x) { return x.value; })) verify();
    });
    b.addEventListener('keydown', function (e) {
      if (e.key === 'Backspace' && !b.value && i) { boxes[i - 1].focus(); boxes[i - 1].value = ''; e.preventDefault(); }
      if (e.key === 'ArrowLeft' && i) boxes[i - 1].focus();
      if (e.key === 'ArrowRight' && i < 5) boxes[i + 1].focus();
    });
    b.addEventListener('paste', function (e) { var t = (e.clipboardData || window.clipboardData).getData('text'); if (t) { e.preventDefault(); fill(t.replace(/\D/g, ''), i); } });
    b.addEventListener('focus', function () { b.select(); });
  });
  function fill(digits, from) {
    digits.slice(0, 6 - from).split('').forEach(function (c, k) { boxes[from + k].value = c; boxes[from + k].classList.remove('bad'); });
    var next = boxes.filter(function (x) { return !x.value; })[0];
    if (next) next.focus(); else { boxes[5].focus(); verify(); }
  }

  fEmail.addEventListener('submit', function (e) { e.preventDefault(); sendCode(); });
  fCode.addEventListener('submit', function (e) { e.preventDefault(); verify(); });
  email.addEventListener('input', function () { email.classList.remove('bad'); mEmail.textContent = ''; });
  resend.addEventListener('click', function () { email.value = current; sendCode(); });
  q('[data-back]').addEventListener('click', function () { clearInterval(timer); show('email'); email.focus(); });
  q('[data-out]').addEventListener('click', function () {
    if (AUTH.live) post(AUTH.logoutUrl, {});
    setUser(null); paint(); d.close();
  });
  d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('[data-x]')) d.close(); });
  d.addEventListener('close', function () { clearInterval(timer); });

  /* header buttons */
  function paint() {
    var u = getUser();
    document.querySelectorAll('[data-login]').forEach(function (b) {
      b.classList.toggle('in', !!u);
      var s = b.querySelector('span'); if (s) s.textContent = u ? 'MY PASS' : 'LOG IN';
      b.setAttribute('aria-label', u ? 'My pass' : 'Log in');
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-login]'); if (!b) return;
    e.preventDefault();
    if (getUser()) openMe(); else { show('email'); mEmail.textContent = ''; email.classList.remove('bad'); }
    d.showModal();
    if (!getUser()) email.focus();
  });
  paint();
})();
