/* Draws one of the forms in forms-config.js into the page and sends it.
   The page sets <body data-form="apply"> (or host, nominate, speak, volunteer, partner) and has
   the empty #form, #done and #closed blocks. Uses photo-shrink.js for photos.
   What it does: draws the questions, shows follow-up questions (or a whole follow-up part) when their answer is picked,
   keeps the typing on this device until it's sent (not photos), checks the answers with the
   same rules as the server, sends them to submit-form, then uploads each photo. With no
   server (a preview), sending just shows what the person would see.
   With ?edit=<reference> (the link in My pass) it opens the person's own answers instead
   (my-form.mjs; they must be logged in with the email they sent it from), lets them change
   them until the form closes and saves with submit-form?edit=. Photos already sent stay;
   more can be added. After the form closes the answers are shown but can't be changed. */
(function () {
  var KEY = document.body.getAttribute('data-form'), API = window.MBC_FORMS, F = API && API.forms[KEY];
  var form = document.getElementById('form'), FN = '/.netlify/functions/';
  if (!F) return;
  var EDIT = new URLSearchParams(location.search).get('edit') || '';
  if (!/^[A-Z]{3}-[0-9A-F]{8}$/.test(EDIT) || EDIT.slice(0, 3) !== F.ref) EDIT = '';
  var had = {}, locked = false;   /* edit mode: photos already sent (kind → count); the form has closed */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dmy(d) { var p = d.split('-'); return +p[2] + ' ' + MON[+p[1] - 1]; }
  var FIELDS = API.fields(F), COLORS = ['--mk', '--br', '--cr', '--or'];

  var th = $('#theme'); if (th) th.addEventListener('click', function () {
    var t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('mbc-theme', t); } catch (e) {}
  });

  /* closed after the last day (India time) */
  var today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  if (F.closes) {
    var cl = $('#closes'); if (cl) cl.textContent = 'Closes ' + dmy(F.closes) + '.';
    if (today > F.closes && !EDIT) { form.hidden = true; $('#closed').hidden = false; $('#closedText').textContent = 'This form closed on ' + dmy(F.closes) + '. Write to us from the contact page instead.'; return; }
  }

  /* ---------- draw the questions ---------- */
  function hint(x) { return x.hint ? ' <em>' + esc(x.hint) + '</em>' : ''; }
  function opt(x) { return x.req || x.t === 'photos' ? '' : ' <span class="opt">(optional)</span>'; }
  /* prices from tickets-config.js, when the page loads it: {perDay} and {bothDays} for a stall */
  function prices(t) {
    var st = (window.MBC_TICKETS || {}).stall; if (!st) return t;
    return t.replace(/\{perDay\}/g, st.perDay.toLocaleString('en-IN')).replace(/\{bothDays\}/g, (2 * st.perDay).toLocaleString('en-IN'));
  }
  function field(x) {
    var full = x.full || x.t === 'textarea' || x.t === 'links' || x.t === 'photos' || x.t === 'choice' || x.t === 'checks' || x.t === 'place' || x.t === 'info' || x.t === 'budget' || x.t === 'people';
    var wrapA = '<div class="f' + (full ? ' full' : '') + '" data-k="' + x.k + '"' + (x.show ? ' hidden' : '') + '>';
    var id = 'f-' + x.k, lab = '<label for="' + id + '">' + esc(x.label) + opt(x) + hint(x) + '</label>';
    var span = '<span>' + esc(x.label) + opt(x) + hint(x) + '</span>';
    var common = ' class="in" id="' + id + '" name="' + x.k + '"' + (x.req ? ' required' : '') + (x.ph ? ' placeholder="' + esc(x.ph) + '"' : '') + (x.auto ? ' autocomplete="' + x.auto + '"' : '');
    switch (x.t) {
      /* text written in forms-config.js (not by visitors), so it may hold <b> */
      case 'info': return wrapA + '<div class="costs"><p>' + prices(x.text) + '</p></div></div>';
      case 'budget': return wrapA + '<p class="ex" data-ex="' + x.k + '" aria-live="polite"></p></div>';
      case 'place':
        return wrapA + lab + '<input' + common + ' type="url" inputmode="url" maxlength="500" placeholder="https://maps.app.goo.gl/…">' +
          '<p class="pnote" data-pnote="' + x.k + '" aria-live="polite"></p></div>';
      case 'text': return wrapA + lab + '<input' + common + ' maxlength="' + (x.max || 200) + '"></div>';
      case 'email': return wrapA + lab + '<input' + common + ' type="email" maxlength="120"></div>';
      case 'phone': return wrapA + lab + '<input' + common + ' type="tel" maxlength="24"></div>';
      case 'url': return wrapA + lab + '<input' + common + ' type="url" inputmode="url" maxlength="500"></div>';
      case 'number': return wrapA + lab + '<input' + common + ' type="number" inputmode="numeric" min="' + (x.min || 0) + '" max="' + (x.max || 1e9) + '"></div>';
      case 'money': return wrapA + lab + '<div class="rup"><span>₹</span><input' + common + ' inputmode="numeric" placeholder="0"></div></div>';
      case 'textarea': return wrapA + lab + '<textarea' + common + ' maxlength="' + (x.max || 2000) + '" rows="' + (x.rows || 4) + '"></textarea>' + (x.count ? '<span class="count" data-count="' + x.k + '"></span>' : '') + '</div>';
      case 'choice': case 'checks':
        return wrapA + span + '<div class="choice" role="' + (x.t === 'choice' ? 'radiogroup' : 'group') + '" aria-label="' + esc(x.label) + '">' + x.opts.map(function (o) {
          return '<label><input type="' + (x.t === 'choice' ? 'radio' : 'checkbox') + '" name="' + x.k + '" value="' + esc(o) + '">' + esc(o) + '</label>';
        }).join('') + '</div></div>';
      case 'links': return wrapA + span + '<div class="links" data-links="' + x.k + '"></div><button class="link-add" type="button" data-addlink="' + x.k + '">+ ADD ANOTHER LINK</button></div>';
      case 'people': return wrapA + span + '<div class="people" data-people="' + x.k + '"></div><button class="link-add" type="button" data-addperson="' + x.k + '">+ ' + esc((x.add || 'Add another person').toUpperCase()) + '</button></div>';
      case 'photos':
        var one = x.max === 1;
        return wrapA + span + '<div class="drop" data-drop="' + x.kind + '">' + (one ? '<div class="me-pic" data-pic="' + x.kind + '" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></div>' : '') +
          '<p data-note="' + x.kind + '">' + (one ? 'No photo yet.' : 'No photos yet. ' + (x.min || 1) + ' to ' + x.max + ' photos, any photo format; we shrink them before sending.') + '</p>' +
          '<label class="btn sm">' + (one ? 'CHOOSE PHOTO' : 'ADD PHOTOS') + '<input type="file" accept="image/*" data-file="' + x.kind + '"' + (one ? '' : ' multiple') + ' hidden></label></div>' +
          (one ? '' : '<div class="thumbs" data-thumbs="' + x.kind + '"></div>') + '</div>';
    }
    return '';
  }
  form.innerHTML = '<p class="prev" id="prev" hidden>PREVIEW: no server here, so sending only shows what you would see. Nothing is saved.</p>' +
    (EDIT ? '<div class="editbar" id="editbar" aria-live="polite"><p>Opening your answers…</p></div>' : '') +
    '<div class="errs" id="errs" role="alert" tabindex="-1" hidden></div>' +
    F.sections.map(function (s, i) {
      return '<section class="blk" data-sec="' + i + '" aria-labelledby="h' + (i + 1) + '"' + (s.show ? ' hidden' : '') + '><h2 class="u" id="h' + (i + 1) + '"><span class="n">' + (i + 1) + '</span>' + esc(s.h) + '</h2>' + (s.sub ? '<p class="sub">' + esc(s.sub) + '</p>' : '') +
        '<div class="card" style="--c:var(' + COLORS[i % COLORS.length] + ')"><div class="grid">' + s.fields.map(field).join('') + '</div></div></section>';
    }).join('') +
    '<div class="hp" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
    '<label class="agree"><input type="checkbox" name="consent"><span>' + esc(F.consent || 'The Make Break Create team may contact me about this.') + ' (<a href="privacy.html" style="text-decoration:underline">Privacy</a>)</span></label>' +
    '<button class="btn y" type="submit" id="send">' + esc(EDIT ? 'SAVE CHANGES' : F.page.send) + '</button>' +
    '<div class="prog" id="prog" aria-live="polite" hidden><span id="progText"></span><div class="bar2"><i id="progBar"></i></div></div>';
  var steps = $('#steps'); if (steps) steps.innerHTML = F.sections.map(function (s, i) { return '<li data-step="' + i + '"' + (s.show ? ' hidden' : '') + '><b>0' + (i + 1) + '</b>' + esc(s.h.toUpperCase()) + '</li>'; }).join('');

  /* ---------- links: up to 6 boxes ---------- */
  function addLink(k, v) {
    var box = $('[data-links=' + k + ']'); if (!box || box.children.length >= 6) return;
    var i = document.createElement('input'); i.className = 'in'; i.type = 'url'; i.inputMode = 'url'; i.maxLength = 300; i.placeholder = 'https://'; i.value = v || '';
    i.setAttribute('aria-label', 'Link ' + (box.children.length + 1)); box.appendChild(i);
    $('[data-addlink=' + k + ']').hidden = box.children.length >= 6; return i;
  }
  $$('[data-addlink]').forEach(function (b) { b.addEventListener('click', function () { var i = addLink(b.dataset.addlink); if (i) i.focus(); }); });
  form.addEventListener('change', function (e) {
    var t = e.target;
    if ((t.type === 'url' || t.closest('[data-links]')) && t.value.trim() && !/^https?:\/\//i.test(t.value.trim())) t.value = 'https://' + t.value.trim().replace(/^\/+/, '');
  });
  /* ---------- people: one card each (name, email, phone), "+ add another", "remove" ---------- */
  var pid = 0;
  function fieldOf(k) { return FIELDS.filter(function (f) { return f.k === k; })[0]; }
  function renumber(k) {
    var x = fieldOf(k), box = $('[data-people=' + k + ']'), cards = $$('.person', box), keep = x.req ? (x.min || 1) : 0;
    cards.forEach(function (c, i) {
      c.querySelector('.who b').textContent = (x.one || 'Person') + ' ' + (i + (x.from || 1)) + (i === 0 && x.lead ? ' · ' + x.lead : '');
      c.querySelector('[data-rmperson]').hidden = locked || cards.length <= keep;
    });
    $('[data-addperson=' + k + ']').hidden = locked || cards.length >= (x.max || 8);
  }
  function addPerson(k, v) {
    var x = fieldOf(k), box = $('[data-people=' + k + ']'); if (!box || box.children.length >= (x.max || 8)) return;
    v = v || {}; var n = ++pid, c = document.createElement('div'); c.className = 'person';
    function box1(p, lab, type, max) {
      return '<div class="f"><label for="pp' + n + p + '">' + lab + '</label><input class="in" id="pp' + n + p + '" data-pk="' + p + '" type="' + type + '" maxlength="' + max + '" autocomplete="off"></div>';
    }
    c.innerHTML = '<p class="who"><b></b><button type="button" class="rmp" data-rmperson>REMOVE</button></p><div class="grid">' +
      box1('name', 'Name', 'text', 80) + box1('email', 'Email', 'email', 120) + box1('phone', 'Phone', 'tel', 24) + '</div>';
    ['name', 'email', 'phone'].forEach(function (p) { c.querySelector('[data-pk=' + p + ']').value = v[p] || ''; });
    box.appendChild(c); renumber(k); return c;
  }
  $$('[data-addperson]').forEach(function (b) { b.addEventListener('click', function () { var c = addPerson(b.dataset.addperson); if (c) c.querySelector('input').focus(); save(); }); });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-rmperson]'); if (!b) return;
    var box = b.closest('[data-people]'); box.removeChild(b.closest('.person')); renumber(box.dataset.people); save();
  });

  /* money: shown with Indian commas */
  FIELDS.filter(function (x) { return x.t === 'money'; }).forEach(function (x) {
    form[x.k].addEventListener('blur', function () { var v = this.value.replace(/[,\s₹]/g, ''); if (/^\d+$/.test(v)) this.value = (+v).toLocaleString('en-IN'); });
  });

  /* ---------- reading the answers ---------- */
  function value(x) {
    if (x.t === 'choice') { var r = form.querySelector('[name=' + x.k + ']:checked'); return r ? r.value : ''; }
    if (x.t === 'checks') return $$('[name=' + x.k + ']:checked', form).map(function (i) { return i.value; });
    if (x.t === 'links') return $$('[data-links=' + x.k + '] input').map(function (i) { return i.value.trim(); }).filter(Boolean);
    if (x.t === 'photos') return null;
    if (x.t === 'people') return $$('[data-people=' + x.k + '] .person').map(function (c) {
      var o = {}; ['name', 'email', 'phone'].forEach(function (p) { o[p] = c.querySelector('[data-pk=' + p + ']').value.trim(); }); return o;
    }).filter(function (o) { return o.name || o.email || o.phone; });
    if (x.t === 'place') { var P = pins[x.k]; return { lat: P.pin ? P.pin[0] : null, lng: P.pin ? P.pin[1] : null, link: form[x.k].value.trim() }; }
    return form[x.k].value;
  }
  function answers() {
    var b = { photos: {} };
    FIELDS.forEach(function (x) { if (x.t === 'photos') b.photos[x.kind] = (had[x.kind] || 0) + (photos[x.kind] || []).length; else if (x.t !== 'info' && x.t !== 'budget') b[x.k] = value(x); });
    b.consent = form.consent.checked; b.website = form.website.value;
    return b;
  }
  /* follow-up questions */
  function toggles() {
    var d = {}; FIELDS.forEach(function (x) { if (x.t === 'choice') d[x.k] = value(x); });
    FIELDS.forEach(function (x) { if (x.show) $('[data-k=' + x.k + ']').hidden = x.show.in.indexOf(d[x.show.k]) < 0; });
    F.sections.forEach(function (s, i) {
      if (!s.show) return; var off = s.show.in.indexOf(d[s.show.k]) < 0;
      $('[data-sec="' + i + '"]').hidden = off; var st = $('[data-step="' + i + '"]'); if (st) st.hidden = off;
    });
    /* the parts showing are numbered 1, 2, 3… with no gaps */
    var no = 0;
    F.sections.forEach(function (s, i) {
      if ($('[data-sec="' + i + '"]').hidden) return; no++;
      $('[data-sec="' + i + '"] .n').textContent = no; var st = $('[data-step="' + i + '"] b'); if (st) st.textContent = '0' + no;
    });
  }
  form.addEventListener('change', toggles);
  function counters() {
    FIELDS.forEach(function (x) {
      if (!x.count) return; var t = form[x.k], c = $('[data-count=' + x.k + ']'), n = t.value.length, min = x.min || 0;
      c.textContent = n < min ? (min - n) + ' more characters at least' : n + ' / ' + (x.max || 2000);
    });
  }
  form.addEventListener('input', counters);

  /* ---------- where it is: a link from Google Maps ---------- */
  /* An earlier version of the form had a map with a pin. A pin from then (in a saved draft or an
     answer being changed) is kept until a new link is pasted, so nobody loses it. */
  var pins = {};
  FIELDS.filter(function (x) { return x.t === 'place'; }).forEach(function (x) {
    var P = pins[x.k] = { pin: null }, note = $('[data-pnote=' + x.k + ']');
    function looks(v) { return /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.(com|co\.in|in)\/maps|maps\.google\.(com|co\.in|in)([\/?#]|$))/i.test(v); }
    P.show = function () {
      var v = form[x.k].value.trim();
      note.classList.remove('err');
      if (!v) note.textContent = P.pin ? 'We have the pin you dropped earlier. Paste a Google Maps link to replace it.' : '';
      else if (!looks(v)) { note.textContent = 'That doesn’t look like a Google Maps link. In Google Maps: open the place, press Share, then Copy link.'; note.classList.add('err'); }
      else note.innerHTML = '<a href="' + esc(v) + '" target="_blank" rel="noopener" style="text-decoration:underline">Open the link</a> to check it shows the right place.';
    };
    form[x.k].addEventListener('change', function () {
      var v = this.value.trim();
      if (v && !/^https?:\/\//i.test(v)) this.value = v = 'https://' + v.replace(/^\/+/, '');
      if (v) P.pin = null;   /* a new link replaces an old pin */
      P.show(); save();
    });
  });

  /* ---------- the budget: a worked example under the cost questions ---------- */
  function rupees(v) { v = String(v || '').replace(/[,\s₹]/g, ''); return /^\d+$/.test(v) ? +v : NaN; }
  function inr(n) { return '₹' + n.toLocaleString('en-IN'); }
  function examples() {
    FIELDS.filter(function (x) { return x.t === 'budget'; }).forEach(function (x) {
      var f = rupees(form[x.fixed].value), p = rupees(form[x.per].value), s = +form[x.seats].value || 0, out = $('[data-ex=' + x.k + ']');
      if (isNaN(f) || isNaN(p)) { out.innerHTML = ''; return; }
      var ns = [1, 5, s > 1 && s !== 5 ? s : 10].filter(function (n, i, a) { return a.indexOf(n) === i; });
      out.innerHTML = ns.map(function (n) { return n + ' participant' + (n === 1 ? '' : 's') + ': ' + inr(f) + ' + ' + n + ' × ' + inr(p) + ' = <b>' + inr(f + n * p) + '</b>'; }).join('<br>');
    });
  }
  form.addEventListener('input', examples);

  /* ---------- photos (shrunk here first: photo-shrink.js) ---------- */
  var photos = {}, busy = 0;
  function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB'; }
  function noteOf(kind) { return $('[data-note=' + kind + ']'); }
  function drawPhotos(x) {
    var list = photos[x.kind] || [], note = noteOf(x.kind), old = had[x.kind] || 0;
    var addBtn = $('[data-file=' + x.kind + ']').parentNode;
    addBtn.hidden = locked || old >= x.max;
    if (old && !list.length) {
      note.classList.remove('err');
      note.textContent = old >= x.max ? (old === 1 ? 'Photo already sent.' : old + ' photos already sent (the most there can be).') + ' To change ' + (old === 1 ? 'it' : 'them') + ', email us with your reference.'
        : old + ' photo' + (old === 1 ? '' : 's') + ' already sent.' + (locked ? '' : ' You can add up to ' + (x.max - old) + ' more.');
      if (x.max !== 1) $('[data-thumbs=' + x.kind + ']').innerHTML = '';
      return;
    }
    if (x.max === 1) {
      var p = list[0], pic = $('[data-pic=' + x.kind + ']');
      if (p && !p.busy) { pic.style.backgroundImage = 'url("' + p.url + '")'; pic.innerHTML = ''; note.classList.remove('err'); note.textContent = p.name + ' · ' + kb(p.blob.size) + ' ' + (p.blob.type === 'image/webp' ? 'WebP' : 'JPEG') + '. Choose another to replace it.'; }
      else if (p) note.textContent = 'Shrinking ' + p.name + '…';
      return;
    }
    $('[data-thumbs=' + x.kind + ']').innerHTML = list.map(function (p, i) {
      return p.busy ? '<div class="th busy">shrinking…</div>' :
        '<div class="th" style="background-image:url(\'' + p.url + '\')"><button type="button" data-rm="' + x.kind + ':' + i + '" aria-label="Remove ' + esc(p.name) + '">×</button><small>' + kb(p.blob.size) + '</small></div>';
    }).join('');
    var n = list.filter(function (p) { return !p.busy; }).length, all = n + old;
    if (!note.classList.contains('err') || !n) {
      note.classList.remove('err');
      note.textContent = (old ? old + ' already sent, ' + n + ' new. ' : '') + (!all ? 'No photos yet.' : all + ' photo' + (all === 1 ? '' : 's') + (all < (x.min || 1) ? ': add ' + ((x.min || 1) - all) + ' more.' : all >= x.max ? ' (the most you can add).' : '.'));
    }
    addBtn.hidden = locked || all >= x.max;
  }
  function addPhotos(x, files) {
    files = [].slice.call(files || []);
    var list = photos[x.kind] = photos[x.kind] || [], note = noteOf(x.kind);
    if (x.max === 1) { files = files.slice(0, 1); if (files.length) { list.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); }); list.length = 0; } }
    var room = x.max - list.length - (had[x.kind] || 0);
    if (files.length > room) { note.textContent = 'Up to ' + x.max + ' photos: ' + (room > 0 ? 'only the first ' + room + ' were added.' : 'remove one to add another.'); note.classList.add('err'); files = files.slice(0, Math.max(0, room)); }
    files.forEach(function (file) {
      var slot = { name: file.name, busy: true }; list.push(slot); busy++; drawPhotos(x);
      window.MBC_SHRINK(file, x.edge || 2000).then(function (b) { slot.blob = b; slot.url = URL.createObjectURL(b); slot.busy = false; },
        function (e) { list.splice(list.indexOf(slot), 1); note.textContent = file.name + ': ' + e.message; note.classList.add('err'); })
        .then(function () { busy--; drawPhotos(x); });
    });
  }
  FIELDS.filter(function (x) { return x.t === 'photos'; }).forEach(function (x) {
    $('[data-file=' + x.kind + ']').addEventListener('change', function () { noteOf(x.kind).classList.remove('err'); addPhotos(x, this.files); this.value = ''; });
    var d = $('[data-drop=' + x.kind + ']');
    d.addEventListener('dragover', function (e) { e.preventDefault(); d.classList.add('over'); });
    d.addEventListener('dragleave', function () { d.classList.remove('over'); });
    d.addEventListener('drop', function (e) { e.preventDefault(); d.classList.remove('over'); addPhotos(x, e.dataTransfer.files); });
  });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-rm]'); if (!b) return;
    var parts = b.dataset.rm.split(':'), x = FIELDS.filter(function (f) { return f.kind === parts[0]; })[0], p = photos[parts[0]].splice(+parts[1], 1)[0];
    if (p && p.url) URL.revokeObjectURL(p.url); noteOf(parts[0]).classList.remove('err'); drawPhotos(x);
  });

  /* ---------- the typing is kept on this device until it's sent (photos aren't) ---------- */
  var DRAFT = 'mbc-form-' + KEY + (EDIT ? '-' + EDIT : '');
  function save() { if (EDIT) return; var b = answers(); delete b.photos; delete b.website; delete b.consent; try { localStorage.setItem(DRAFT, JSON.stringify(b)); } catch (e) {} }
  function fill(draft) {
    FIELDS.forEach(function (x) {
      var v = draft && draft[x.k];
      if (x.t === 'links') {
        var box = $('[data-links=' + x.k + ']'); box.innerHTML = '';
        (v || []).forEach(function (l) { addLink(x.k, l); }); if (!box.children.length) addLink(x.k); return;
      }
      if (x.t === 'people') {
        $('[data-people=' + x.k + ']').innerHTML = '';
        (Array.isArray(v) ? v : []).forEach(function (p) { addPerson(x.k, p); });
        while ($('[data-people=' + x.k + ']').children.length < (x.req ? (x.min || 1) : 0)) addPerson(x.k);
        renumber(x.k); return;
      }
      if (v == null || x.t === 'photos' || x.t === 'info' || x.t === 'budget') return;
      if (x.t === 'place') { form[x.k].value = v.link || ''; pins[x.k].pin = !v.link && v.lat != null && v.lng != null && API.inIndia(+v.lat, +v.lng) ? [+v.lat, +v.lng] : null; pins[x.k].show(); return; }
      if (x.t === 'choice') { $$('[name=' + x.k + ']', form).forEach(function (i) { i.checked = i.value === v; }); return; }
      if (x.t === 'checks') { $$('[name=' + x.k + ']', form).forEach(function (i) { i.checked = v.indexOf(i.value) >= 0; }); return; }
      form[x.k].value = x.t === 'money' && typeof v === 'number' ? v.toLocaleString('en-IN') : v;
    });
    toggles(); counters(); examples();
  }
  var draft = null; try { draft = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch (e) {}
  fill(EDIT ? null : draft);
  form.addEventListener('input', save); form.addEventListener('change', save);

  /* ---------- edit mode: the person's own answers, from the server ---------- */
  function editBar(html) { $('#editbar').innerHTML = html; }
  function lock() {
    locked = true;
    $$('input, textarea, select', form).forEach(function (i) { if (i.name !== 'website') i.disabled = true; });
    $$('[data-addlink], [data-addperson], [data-rmperson], [data-locate], [data-unpin], #send, .agree', form).forEach(function (b) { b.hidden = true; });
    FIELDS.filter(function (x) { return x.t === 'photos'; }).forEach(drawPhotos);
  }
  /* the team has listed it (a Studio Experiment, a studio, a speaker, a nominee on the website) */
  function lockedText(ref, why, when) {
    return '<p><b>Your answers</b> · reference <code>' + esc(ref) + '</code>' + (when ? ' · ' + esc(when) : '') + '.</p><p>Good news: ' + esc(why) +
      ', so the answers can’t be changed here any more. Need to fix something? <a href="contact.html">Write to us</a> with your reference. <a href="pass.html#forms">Back to My pass</a></p>';
  }
  if (EDIT) {
    form.hidden = false; $('#send').disabled = true;
    fetch(FN + 'my-form?ref=' + encodeURIComponent(EDIT), { headers: { Accept: 'application/json' } }).then(function (r) {
      if ((r.headers.get('content-type') || '').indexOf('json') < 0) return { status: 0, body: {} };
      return r.json().then(function (b) { return { status: r.status, body: b }; });
    }, function () { return { status: -1, body: {} }; }).then(function (r) {
      var b = r.body || {};
      if (r.status === 0 || r.status === 503) {   /* a preview with no server: the typing kept on this device, and the fewest photos it needs */
        demo = true; $('#prev').hidden = false;
        FIELDS.forEach(function (x) { if (x.t === 'photos' && x.req) had[x.kind] = x.min || 1; });
        var d0 = null; try { d0 = JSON.parse(localStorage.getItem('mbc-form-' + KEY) || 'null'); } catch (e) {}
        b = { ok: true, ref: EDIT, data: d0 || {}, at: new Date().toISOString(), closes: F.closes, open: !F.closes || today <= F.closes };
        if (/[?&]locked/.test(location.search)) { b.open = false; b.locked = 'the team has listed it'; }   /* preview the locked view */
      } else if (r.status !== 200) {
        form.querySelector('.agree').hidden = true; $('#send').hidden = true;
        $$('.blk', form).forEach(function (s) { s.hidden = true; });
        editBar(r.status === 401
          ? '<p><b>Log in to see your answers.</b> Use the email you sent this form from.</p><p><a class="btn y" href="pass.html#forms">LOG IN ON MY PASS</a></p>'
          : '<p><b>' + esc(b.message || 'We couldn’t open your answers just now.') + '</b></p><p><a class="btn" href="pass.html#forms">BACK TO MY PASS</a></p>');
        return;
      } else had = b.photos || {};
      fill(b.data);
      form.email.readOnly = true; form.email.title = 'The email can’t be changed: it’s how you log in.';
      form.email.style.cssText = 'background:var(--bg2);color:var(--ink2);cursor:not-allowed';
      form.consent.checked = true;
      FIELDS.filter(function (x) { return x.t === 'photos'; }).forEach(drawPhotos);
      var when = 'Sent ' + dmy(String(b.at).slice(0, 10)) + (b.edited ? ', last changed ' + dmy(String(b.edited).slice(0, 10)) : '');
      if (b.open) {
        $('#send').disabled = false;
        editBar('<p><b>Your answers</b> · reference <code>' + esc(b.ref) + '</code> · ' + esc(when) + '.</p><p>Change anything and press Save changes' +
          (b.closes ? ', until ' + esc(dmy(b.closes)) : '') + '. Photos you’ve sent stay; you can add more. <a href="pass.html#forms">Back to My pass</a></p>');
      } else if (b.locked) {
        lock();
        editBar(lockedText(b.ref, b.locked, when));
      } else {
        lock();
        editBar('<p><b>Your answers</b> · reference <code>' + esc(b.ref) + '</code> · ' + esc(when) + '.</p><p>This form closed on ' + esc(dmy(b.closes)) +
          ', so the answers can’t be changed any more. Need to fix something? <a href="contact.html">Write to us</a> with your reference. <a href="pass.html#forms">Back to My pass</a></p>');
      }
    });
  }

  /* ---------- errors ---------- */
  function showErrors(list) {
    var box = $('#errs');
    $$('[aria-invalid]', form).forEach(function (x) { x.removeAttribute('aria-invalid'); });
    if (!list.length) { box.hidden = true; return; }
    box.innerHTML = '<b>Please fix ' + (list.length === 1 ? 'this' : 'these ' + list.length + ' things') + ':</b><ul>' + list.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>';
    box.hidden = false; box.focus(); box.scrollIntoView({ block: 'start' });
  }
  /* mark the boxes that still need an answer */
  function markBad(keys) {
    keys.forEach(function (k) { var el = form.querySelector('#f-' + k) || form.querySelector('[data-links=' + k + '] input') || form.querySelector('[data-people=' + k + '] input'); if (el) el.setAttribute('aria-invalid', 'true'); });
  }

  /* ---------- sending: the words first, then each photo ---------- */
  var demo = false, sent = null;
  function post(body) {
    if (demo) return Promise.resolve({ status: 200, body: { ok: true, id: EDIT || F.ref + '-PREVIEW1', upload: Object.keys(body.photos).some(function (k) { return body.photos[k] > (had[k] || 0); }) ? { exp: 0, sig: '' } : null } });
    return fetch(FN + 'submit-form?form=' + KEY + (EDIT ? '&edit=' + EDIT : ''), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      if ((r.headers.get('content-type') || '').indexOf('json') < 0) return { status: 0, body: {} };
      return r.json().then(function (b) { return { status: r.status, body: b }; });
    }, function () { return { status: -1, body: { message: 'No connection. Check your internet and press Send again.' } }; });
  }
  function upload(p) {
    if (demo) return new Promise(function (ok) { setTimeout(function () { ok({ status: 200, body: { ok: true } }); }, 180); });
    var u = sent.upload, q = '?id=' + encodeURIComponent(sent.id) + '&exp=' + u.exp + '&sig=' + u.sig + '&kind=' + p.kind;
    return fetch(FN + 'apply-photo' + q, { method: 'POST', headers: { 'Content-Type': p.blob.type }, body: p.blob })
      .then(function (r) { return r.json().then(function (b) { return { status: r.status, body: b }; }, function () { return { status: r.status, body: {} }; }); },
        function () { return { status: -1, body: { message: 'No connection.' } }; });
  }
  function progress(text, done, total) { $('#prog').hidden = false; $('#progText').textContent = text; $('#progBar').style.width = (total ? Math.round(done / total * 100) : 0) + '%'; }
  var queue = null;

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) { showErrors(['Photos are still being shrunk. Give it a few seconds and press Send again.']); return; }
    var body = answers(), c = API.check(KEY, body);
    showErrors(c.errors); if (c.errors.length) { markBad(c.bad); return; }
    var btn = $('#send'); btn.disabled = true; btn.textContent = 'SENDING…';
    /* the photos to upload (fixed once the answers are saved, so a retry only resends the missing ones) */
    if (!sent) { queue = []; Object.keys(photos).forEach(function (k) { if (c.photos[k]) photos[k].forEach(function (p) { queue.push({ kind: k, blob: p.blob, name: 'photo ' + (queue.length + 1) }); }); }); }
    var step = sent ? Promise.resolve({ status: 200, body: sent }) : (progress('Sending…', 0, queue.length + 1), post(body));
    step.then(function (r) {
      if (r.status === 0 && !demo) { demo = true; $('#prev').hidden = false; return post(body); }
      return r;
    }).then(function (r) {
      if (r.status === 409 && EDIT && r.body.locked) {   /* listed by the team while the page was open */
        $('#prog').hidden = true; btn.textContent = 'SAVE CHANGES'; lock();
        editBar(lockedText(EDIT, r.body.locked)); $('#editbar').scrollIntoView({ block: 'start' }); return;
      }
      if (r.status !== 200) {
        btn.disabled = false; btn.textContent = EDIT ? 'SAVE CHANGES' : F.page.send; $('#prog').hidden = true;
        showErrors(r.body.errors || [r.body.message || 'Something went wrong. Press Send again.']); return;
      }
      sent = r.body;
      if (!sent.upload) return finish([]);
      var todo = queue.filter(function (p) { return !p.done; }), failed = [], i = 0;
      function next() {
        if (i >= todo.length) return finish(failed);
        var p = todo[i++];
        progress('Uploading ' + p.name + ' (' + i + ' of ' + todo.length + ')…', i - 1, todo.length);
        return upload(p).then(function (u) {
          if (u.status === 200 || (u.status === 409 && !u.body.busy)) { p.done = true; return next(); }
          if (u.status === 409 && u.body.busy) { i--; return new Promise(function (ok) { setTimeout(ok, 1500); }).then(next); }
          failed.push({ p: p, why: u.body.message || 'It didn’t go through.' }); return next();
        });
      }
      return next();
    });
    function finish(failed) {
      progress('Done.', 1, 1);
      if (failed.length) {
        btn.disabled = false; btn.textContent = 'TRY THE PHOTOS AGAIN';
        showErrors(['Your answers are saved (' + sent.id + '), but ' + failed.length + ' photo' + (failed.length === 1 ? '' : 's') + ' didn’t upload: ' +
          failed.map(function (f) { return f.p.name + ' (' + f.why + ')'; }).join('; ') + '. Press "Try the photos again", or email them to us with your reference.']);
        return;
      }
      try { localStorage.removeItem(DRAFT); } catch (e) {}
      var who = String(c.data[F.greet] || '').trim().split(' ')[0];
      form.hidden = true; $('#done').hidden = false;
      var change = '<p>You can see your answers' + (F.closes ? ' and change them until ' + esc(dmy(F.closes)) : ' and change them') + ': <a href="pass.html#forms" style="text-decoration:underline">log in on My pass</a> with ' + esc(c.data.email) + '.</p>';
      $('#doneCard').innerHTML = EDIT
        ? '<span class="kick">// SAVED</span><h2 class="u">Changes saved</h2><p>Your answers for <code>' + esc(sent.id) + '</code> are updated, and the team sees the new version.</p>' + change +
          (demo ? '<p class="kick">PREVIEW: nothing was actually saved.</p>' : '') + '<p><a class="btn" href="pass.html#forms">BACK TO MY PASS</a></p>'
        : '<span class="kick">// SENT</span><h2 class="u">Thank you' + (who ? ', ' + esc(who) : '') + '</h2>' +
        '<p>Your reference is <code>' + esc(sent.id) + '</code>. We’ve emailed a copy to ' + esc(c.data.email) + '.</p>' +
        '<p>' + esc(F.email.next) + '</p>' + change +
        (demo ? '<p class="kick">PREVIEW: nothing was actually sent.</p>' : '') + '<p><a class="btn" href="index.html">BACK TO THE FESTIVAL</a></p>';
      $('#doneCard').focus(); window.scrollTo(0, 0);
    }
  });
})();
