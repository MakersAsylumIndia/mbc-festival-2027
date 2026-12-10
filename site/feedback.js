/* The "how was it?" card shown once after a form is sent or a payment goes through.
   MBCFeedback.show(box, { t: token, ref, kind: 'form' | 'tickets' | 'stall', name, email })
   - A 1–5 slider, then "What did you like?" (4–5) or "What could we do better?" (1–3).
   - Sent anonymously (the default) or with their name and email: their pick.
   - Once per action: after they send it or press "No thanks", it doesn't come back for that
     reference on this device, and the server keeps only the first rating for it.
   - The token comes from the server's answer (lib/feedback.mjs). Off the live site (local or
     design preview) there's no token: the card works but nothing is sent. */
(function () {
  var LIVE = /(^|\.)makebreakcreate\.xyz$|\.netlify\.app$/.test(location.hostname);
  var WORD = ['', 'Very poor', 'Poor', 'Okay', 'Good', 'Great'];
  var WHAT = { form: 'filling in this form', tickets: 'buying your pass', stall: 'paying for your stall' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function seen(ref) { try { return !!localStorage.getItem('mbc-fb-' + ref); } catch (e) { return false; } }
  function done(ref) { try { localStorage.setItem('mbc-fb-' + ref, '1'); } catch (e) {} }

  var CSS = '.fbk{margin:24px 0 0;padding:20px;border:2px solid var(--line,#1A1A20);background:var(--card,#fff);box-shadow:4px 4px 0 var(--line,#1A1A20);max-width:620px;text-align:left}' +
    '.fbk .kick{display:block;margin-bottom:6px}.fbk h3{margin:0 0 14px;font:800 20px/1.25 Unbounded,system-ui,sans-serif}' +
    '.fbk input[type=range]{width:100%;accent-color:var(--y,#FFD400);height:28px;cursor:pointer}' +
    '.fbk .ticks{display:flex;justify-content:space-between;gap:4px;margin:2px 0 6px}' +
    '.fbk .ticks button{flex:1;padding:6px 2px;border:2px solid var(--line,#1A1A20);background:transparent;color:inherit;font:700 12px/1.2 "JetBrains Mono",monospace;cursor:pointer}' +
    '.fbk .ticks button[aria-pressed=true]{background:var(--y,#FFD400);color:#1A1A20}' +
    '.fbk .say{font:600 14px/1.4 "JetBrains Mono",monospace;min-height:20px;margin:0 0 12px}' +
    '.fbk label.q{display:block;font-weight:600;margin:12px 0 6px}.fbk textarea{width:100%;box-sizing:border-box;padding:10px;border:2px solid var(--line,#1A1A20);background:var(--bg,#fff);color:inherit;font:inherit;min-height:84px}' +
    '.fbk fieldset{border:0;padding:0;margin:14px 0 0}.fbk legend{font-weight:600;margin-bottom:6px;padding:0}' +
    '.fbk .opt{display:flex;gap:8px;align-items:flex-start;margin:6px 0;cursor:pointer}.fbk .opt small{display:block;opacity:.75}' +
    '.fbk .row{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.fbk .err{color:var(--err,#c00);margin:10px 0 0}';

  function show(box, o) {
    o = o || {};
    if (!box || !o.ref || seen(o.ref)) return;
    var demo = !o.t;
    if (demo && LIVE) return;   /* no token on the live site: nothing to send it with */
    if (!document.getElementById('fbk-css')) { var st = document.createElement('style'); st.id = 'fbk-css'; st.textContent = CSS; document.head.appendChild(st); }
    var canName = !!o.email, el = document.createElement('section');
    el.className = 'fbk'; el.setAttribute('aria-label', 'Rate your experience');
    el.innerHTML = '<span class="kick">// ONE QUICK QUESTION</span>' +
      '<h3>How was ' + esc(WHAT[o.kind] || 'it') + '?</h3>' +
      '<input type="range" min="1" max="5" step="1" value="3" aria-label="Your rating, 1 (very poor) to 5 (great)" data-r>' +
      '<div class="ticks" role="group" aria-label="Rating">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-n="' + n + '" aria-pressed="false">' + n + '</button>'; }).join('') + '</div>' +
      '<p class="say" data-say aria-live="polite">Slide or tap a number: 1 is very poor, 5 is great.</p>' +
      '<div data-more hidden>' +
        '<label class="q" for="fbk-t" data-q></label><textarea id="fbk-t" maxlength="1500" data-t placeholder="Optional"></textarea>' +
        '<fieldset><legend>Send it</legend>' +
          '<label class="opt"><input type="radio" name="fbk-who" value="anon" checked><span>Anonymously<small>No name, email or reference goes with it.</small></span></label>' +
          (canName ? '<label class="opt"><input type="radio" name="fbk-who" value="named"><span>With my name and email<small>' + esc(o.name ? o.name + ' · ' : '') + esc(o.email) + ', so we can reply.</small></span></label>' : '') +
        '</fieldset>' +
        '<div class="row"><button type="button" class="btn y" data-send>SEND FEEDBACK</button><button type="button" class="btn" data-no>NO THANKS</button></div>' +
        '<p class="err" data-err hidden></p>' +
      '</div>' +
      '<div class="row" data-skip><button type="button" class="btn" data-no>NO THANKS</button></div>';
    box.appendChild(el);
    var $ = function (s) { return el.querySelector(s); }, rating = 0, busy = false;
    function pick(n) {
      rating = n; $('[data-r]').value = n;
      [].forEach.call(el.querySelectorAll('.ticks button'), function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-n') === n)); });
      $('[data-say]').textContent = n + ' of 5 · ' + WORD[n];
      $('[data-q]').textContent = n >= 4 ? 'What did you like?' : 'What could we do better?';
      $('[data-more]').hidden = false; $('[data-skip]').hidden = true;
    }
    $('[data-r]').addEventListener('input', function () { pick(+this.value); });
    $('[data-r]').addEventListener('change', function () { pick(+this.value); });
    [].forEach.call(el.querySelectorAll('.ticks button'), function (b) { b.addEventListener('click', function () { pick(+b.getAttribute('data-n')); }); });
    [].forEach.call(el.querySelectorAll('[data-no]'), function (b) { b.addEventListener('click', function () { done(o.ref); el.remove(); }); });
    function thanks(msg) { done(o.ref); el.innerHTML = '<span class="kick">// THANK YOU</span><h3>' + esc(msg) + '</h3>'; }
    $('[data-send]').addEventListener('click', function () {
      if (busy || !rating) return;
      var who = el.querySelector('input[name=fbk-who]:checked'), body = { t: o.t, rating: rating, text: $('[data-t]').value, named: !!who && who.value === 'named' };
      if (demo) { var dw = window.MBCFx ? MBCFx.spark(this) : 0; return setTimeout(function () { thanks('Preview: on the live site this goes to the Feedback table in Airtable' + (body.named ? ' with your name and email.' : ', anonymously.'))}, dw); }
      busy = true; this.disabled = true; $('[data-err]').hidden = true;
      var btn = this;
      fetch('/.netlify/functions/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().then(function (j) { return { s: r.status, b: j }; }, function () { return { s: r.status, b: {} }; }); }, function () { return { s: 0, b: {} }; })
        .then(function (r) {
          busy = false;
          if (r.s === 200) { var w = window.MBCFx ? MBCFx.spark(btn) : 0; return setTimeout(function () { thanks('Thanks for telling us.'); }, w); }
          if (r.s === 409 || r.s === 403) return thanks(r.b.message || 'Thank you!');
          btn.disabled = false; $('[data-err]').hidden = false; if (window.MBCFx) MBCFx.shake(btn);
          $('[data-err]').textContent = r.b.message || 'That didn’t go through. Try again in a moment.';
        });
    });
  }
  window.MBCFeedback = { show: show };
})();
