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
   more can be added. After the form closes the answers are shown but can't be changed.
   Save draft (not in edit mode): keeps half-done answers on the server under the person's
   email (draft.mjs; they confirm the email with a 6-digit code the first time), so they can
   finish from any device: ?draft=<id> opens one, and My pass lists them. Photos aren't kept. */
(function () {
  var KEY = document.body.getAttribute('data-form'), API = window.MBC_FORMS, F = API && API.forms[KEY];
  var form = document.getElementById('form'), FN = '/.netlify/functions/';
  if (!F) return;
  var EDIT = new URLSearchParams(location.search).get('edit') || '';
  if (!/^[A-Z]{3}-[0-9A-F]{8}$/.test(EDIT) || EDIT.slice(0, 3) !== F.ref) EDIT = '';
  /* ---------- "I'm not a robot" (Google reCAPTCHA v2 checkbox) ----------
     The site key is public; the secret key is only in Netlify (RECAPTCHA_SECRET, checked by
     submit-form through netlify/lib/captcha.mjs). The tick shows only on the live site and its
     Netlify address (the domains registered with Google), and not when changing sent answers. */
  var RECAPTCHA_SITE_KEY = '6Ldx_UQuAAAAANvlR5SVKwLRkwR3bJlzry6ngrh0';
  var CAP = !EDIT && !!RECAPTCHA_SITE_KEY && /(^|\.)makebreakcreate\.xyz$|\.netlify\.app$/.test(location.hostname), capId = null;
  var DID = EDIT ? '' : new URLSearchParams(location.search).get('draft') || '';   /* the saved draft this is (draft.mjs) */
  if (!/^[a-f0-9]{16}$/.test(DID)) DID = '';
  var had = {}, locked = false;   /* edit mode: photos already sent (kind → count); the form has closed */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /* ---------- phone numbers: a country-code picker and the number (rules in forms-config.js) ---------- */
  /* the closed picker shows the short "IN +91"; the open list shows "India +91" */
  function ccOptions(sel) {
    sel = sel || '91 IN';
    return API.countryCodes.map(function (c) { var v = c[0] + ' ' + c[1]; return '<option value="' + v + '" data-long="' + esc(c[2]) + ' +' + c[0] + '" data-short="' + c[1] + ' +' + c[0] + '"' + (v === sel ? ' selected' : '') + '>' + esc(c[2]) + ' +' + c[0] + '</option>'; }).join('') +
      '<option value="OTHER" data-long="Other (type the full number with its code)" data-short="OTHER"' + (sel === 'OTHER' ? ' selected' : '') + '>Other (type the full number with its code)</option>';
  }
  function ccShort(sel) { [].forEach.call(sel.options, function (o) { o.textContent = o.selected ? o.dataset.short : o.dataset.long; }); }
  function ccLong(sel) { [].forEach.call(sel.options, function (o) { o.textContent = o.dataset.long; }); }
  /* id / attrs: for the number box. The picker and box sit in .tel; the message under them in .er */
  function telBox(id, attrs) {
    return '<div class="tel"><select class="in cc" data-cc aria-label="Country code" autocomplete="tel-country-code">' + ccOptions() + '</select>' +
      '<input class="in" id="' + id + '" type="tel" inputmode="tel" maxlength="24" autocomplete="tel-national" data-tel' + attrs + '></div><p class="er" data-telerr aria-live="polite"></p>';
  }
  function telGet(inp) { return API.phoneJoin(inp.parentNode.querySelector('[data-cc]').value, inp.value); }
  function telSet(inp, v) {
    var sp = API.phoneSplit(v), cc = inp.parentNode.querySelector('[data-cc]');
    cc.value = sp.cc; if (!cc.value) cc.value = '91 IN'; ccShort(cc); inp.value = v ? sp.num : '';
    inp.placeholder = cc.value === 'OTHER' ? '+255 712 345 678' : cc.value === '91 IN' ? '98765 43210' : '';
  }
  /* says what's wrong with a number once it's been typed (and stops saying it once it's fixed) */
  function telCheck(inp, quiet) {
    var v = inp.value.trim(), msg = v ? API.phone(telGet(inp)).err : '', er = inp.parentNode.nextElementSibling;
    if (quiet && !er.textContent && msg) return;
    er.textContent = msg; if (msg) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
  }
  (function () {
    var st = document.createElement('style');
    st.textContent = '.tel{display:flex}.tel .cc{width:118px;flex:none;border-right:0;padding-right:28px;cursor:pointer;appearance:none;-webkit-appearance:none;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 14px) 52%,calc(100% - 8px) 52%;background-size:6px 6px;background-repeat:no-repeat}' +
      '.tel .in:not(.cc){min-width:0;flex:1}.tel .in[aria-invalid=true]{border-color:var(--err)}' +
      '.th.vid{position:relative;background:#000;overflow:hidden}.th.vid video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}.th.vid b{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#fff;font-size:22px;text-shadow:0 1px 4px #000;pointer-events:none}.th.vid button,.th.vid small{z-index:1}' +
      '.er{margin:6px 0 0;font:500 12.5px/1.35 Inter,sans-serif;letter-spacing:0;text-transform:none;color:var(--err)}.er:empty{display:none}';
    document.head.appendChild(st);
  })();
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
  /* every question says whether it must be answered: * (required) or (optional) */
  function opt(x) { return x.req ? ' <span class="rq" aria-hidden="true">*</span><span class="vh"> (required)</span>' : ' <span class="opt">(optional)</span>'; }
  /* how long an answer may be, shown with the question */
  function n0(n) { return Number(n).toLocaleString('en-IN'); }
  function lim(x) {
    if (x.t !== 'textarea' && !(x.t === 'text' && x.min > 2)) return '';
    var mx = x.max || (x.t === 'textarea' ? 2000 : 200), mn = x.min || 0;
    return ' <span class="lim">' + (mn === mx ? mn + ' characters' : mn > 2 ? n0(mn) + '–' + n0(mx) + ' characters' : 'up to ' + n0(mx) + ' characters') + '</span>';
  }
  /* prices from tickets-config.js, when the page loads it: {perDay} and {bothDays} for a stall */
  function prices(t) {
    var T = window.MBC_TICKETS || {}, st = T.stall, rs = T.revenueShare, R = T.resident;
    if (st) t = t.replace(/\{perDay\}/g, st.perDay.toLocaleString('en-IN')).replace(/\{bothDays\}/g, (2 * st.perDay).toLocaleString('en-IN'));
    /* the revenue share (tickets-config.js): {hostShare} {communityShare} {maShare} {earlyPrice} {earlyNet} {hostEarly}.
       The share is on the pass price less the GST inside it. */
    if (rs && R) {
      var net = R.early / (1 + (rs.gst || 0) / 100);
      t = t.replace(/\{hostShare\}/g, rs.eachHost).replace(/\{communityShare\}/g, rs.community).replace(/\{maShare\}/g, rs.makersAsylum)
        .replace(/\{earlyPrice\}/g, R.early.toLocaleString('en-IN')).replace(/\{earlyNet\}/g, Math.round(net).toLocaleString('en-IN'))
        .replace(/\{hostEarly\}/g, Math.round(net * rs.eachHost / 100).toLocaleString('en-IN'));
    }
    return t;
  }
  var LONGER = F.sections.some(function (s) { return s.fields.some(function (f) { return f.video && f.t === 'links'; }); })
    ? 'Longer videos: put them on YouTube or Vimeo and add the link under Video links.'
    : 'Longer videos: put them on YouTube or Vimeo and email us the link with your reference once you’ve sent this.';
  function field(x) {
    var full = x.full || x.t === 'textarea' || x.t === 'links' || x.t === 'photos' || x.t === 'choice' || x.t === 'checks' || x.t === 'place' || x.t === 'info' || x.t === 'budget' || x.t === 'people' || x.t === 'skills' || x.t === 'items';
    var wrapA = '<div class="f' + (full ? ' full' : '') + '" data-k="' + x.k + '"' + (x.show ? ' hidden' : '') + '>';
    var id = 'f-' + x.k, lab = '<label for="' + id + '">' + esc(x.label) + opt(x) + lim(x) + hint(x) + '</label>';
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
      case 'phone': return wrapA + lab + telBox(id, ' name="' + x.k + '"' + (x.req ? ' required' : '')) + '</div>';
      case 'url': return wrapA + lab + '<input' + common + ' type="url" inputmode="url" maxlength="500"></div>';
      case 'number': return wrapA + lab + '<input' + common + ' type="number" inputmode="numeric" min="' + (x.min || 0) + '" max="' + (x.max || 1e9) + '"></div>';
      case 'money': return wrapA + lab + '<div class="rup"><span>₹</span><input' + common + ' inputmode="numeric" placeholder="0"></div></div>';
      case 'textarea': return wrapA + lab + '<textarea' + common + ' maxlength="' + (x.max || 2000) + '" rows="' + (x.rows || 4) + '"></textarea><span class="count" data-count="' + x.k + '" aria-live="polite"></span></div>';
      case 'choice': case 'checks':
        return wrapA + span + '<div class="choice" role="' + (x.t === 'choice' ? 'radiogroup' : 'group') + '" aria-label="' + esc(x.label) + '">' + x.opts.map(function (o) {
          return '<label><input type="' + (x.t === 'choice' ? 'radio' : 'checkbox') + '" name="' + x.k + '" value="' + esc(o) + '">' + esc(o) + '</label>';
        }).join('') + '</div></div>';
      case 'links': return wrapA + span + '<div class="links" data-links="' + x.k + '"></div><button class="link-add" type="button" data-addlink="' + x.k + '">+ ADD ANOTHER LINK</button></div>';
      case 'people': return wrapA + span + '<div class="people" data-people="' + x.k + '"></div><button class="btn sm" type="button" style="justify-self:start;align-self:flex-start;margin-top:4px" data-addperson="' + x.k + '">+ ' + esc((x.add || 'Add another person').toUpperCase()) + '</button></div>';
      case 'skills': return wrapA + span + '<div class="skills" data-skills="' + x.k + '"></div><button class="link-add" type="button" data-addskill="' + x.k + '">+ ' + esc((x.add || 'Add a skill').toUpperCase()) + '</button></div>';
      case 'items': return wrapA + lab + '<div class="items"><input class="in" id="' + id + '" data-itemin="' + x.k + '" maxlength="400" autocomplete="off"' + (x.ph ? ' placeholder="' + esc(x.ph) + '"' : '') + '><button class="btn sm" type="button" data-additem="' + x.k + '">ADD</button></div>' +
        '<ul class="chips" data-items="' + x.k + '" aria-label="' + esc(x.label) + '"></ul></div>';
      case 'photos':
        var one = x.max === 1;
        return wrapA + span + '<div class="drop" data-drop="' + x.kind + '">' + (one ? '<div class="me-pic" data-pic="' + x.kind + '" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></div>' : '') +
          '<p data-note="' + x.kind + '">' + (one ? 'No photo yet.' : 'No photos yet. ' + (x.min || 1) + ' to ' + x.max + (x.video ? ' photos or short video clips.' : ' photos.')) + '</p>' +
          '<p class="fmt">Photos: JPG, PNG, WebP or HEIC (iPhone); we shrink them before sending.' + (x.video ? '<br>Videos: MP4, MOV or WebM, under 4 MB (about 10 seconds). ' + LONGER : '') + '</p>' +
          '<label class="btn sm">' + (one ? 'CHOOSE PHOTO' : x.video ? 'ADD PHOTOS OR VIDEOS' : 'ADD PHOTOS') + '<input type="file" accept="' + (x.video ? 'image/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm' : 'image/*') + '" data-file="' + x.kind + '"' + (one ? '' : ' multiple') + ' hidden></label></div>' +
          (one ? '' : '<div class="thumbs" data-thumbs="' + x.kind + '"></div>') + '</div>';
    }
    return '';
  }
  form.innerHTML = '<p class="prev" id="prev" hidden>PREVIEW: no server here, so sending only shows what you would see. Nothing is saved.</p>' +
    (EDIT ? '<div class="editbar" id="editbar" aria-live="polite"><p>Opening your answers…</p></div>' : '<div class="editbar" id="draftbar" aria-live="polite" hidden></div>') +
    '<div class="errs" id="errs" role="alert" tabindex="-1" hidden></div>' +
    '<p class="rqkey">Questions marked <span class="rq" aria-hidden="true">*</span><span class="vh">with a star</span> must be answered. The rest are optional.</p>' +
    F.sections.map(function (s, i) {
      return '<section class="blk" data-sec="' + i + '" aria-labelledby="h' + (i + 1) + '"' + (s.show ? ' hidden' : '') + '><h2 class="u" id="h' + (i + 1) + '"><span class="n">' + (i + 1) + '</span>' + esc(s.h) + '</h2>' + (s.sub ? '<p class="sub">' + esc(s.sub) + '</p>' : '') +
        '<div class="card" style="--c:var(' + COLORS[i % COLORS.length] + ')"><div class="grid">' + s.fields.map(field).join('') + '</div></div></section>';
    }).join('') +
    '<div class="hp" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
    (EDIT ? '' : '<p class="later" style="max-width:720px;margin:0 0 16px;padding:10px 12px;border:2px dashed var(--line);font-size:13.5px;line-height:1.5"><b>Don’t have everything yet?</b> Fill in your email, press <b>Save draft</b> and finish it later, on this or any device: log in on <a href="pass.html#drafts" style="text-decoration:underline">My pass</a> with the same email and open it under Your drafts. Photos and videos aren’t kept in a draft, so add them just before you send.<br><br><b>You can come back to this.</b> Once it’s sent, log in on <a href="pass.html#forms" style="text-decoration:underline">My pass</a> with the same email to see your answers and change them' + (F.closes ? ', until the form closes on ' + esc(dmy(F.closes)) : ' until the form closes') + ' or until we accept it and list it on the website, whichever comes first.</p>') +
    '<label class="agree"><input type="checkbox" name="consent"><span>' + esc(F.consent || 'The Make Break Create team may contact me about this.') + ' (<a href="privacy.html" style="text-decoration:underline">Privacy</a>)</span></label>' +
    (EDIT ? '' : '<div class="cap" id="cap"></div>') +
    '<div class="sendrow"><button class="btn y" type="submit" id="send">' + esc(EDIT ? 'SAVE CHANGES' : F.page.send) + '</button>' +
    (EDIT ? '' : '<button class="btn" type="button" id="saveDraft">SAVE DRAFT</button>') + '</div>' +
    (EDIT ? '' : '<div class="dbox" id="dbox" aria-live="polite" hidden></div>') +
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
    /* more (co-hosts): links, a few lines and a photo too, all optional */
    var more = !x.more ? '' :
      '<div class="f full"><label for="pp' + n + 'links">Links <span class="opt">(optional)</span> <em>LinkedIn, Instagram, a website. Put a space between links.</em></label><input class="in" id="pp' + n + 'links" data-pk="links" type="text" maxlength="900" autocomplete="off" placeholder="https://"></div>' +
      '<div class="f full"><label for="pp' + n + 'bio">A few lines about them <span class="opt">(optional)</span> <em>What they make, what they teach, where they work.</em></label><textarea class="in" id="pp' + n + 'bio" data-pk="bio" maxlength="800" rows="3"></textarea></div>' +
      '<div class="f full"><span>Their photo <span class="opt">(optional)</span> <em>A clear photo, for the website. Next you fit their face in a circle.</em></span><div class="drop"><div class="me-pic" data-ppic aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></div>' +
      '<p data-phnote>' + (v.photo ? 'Photo already sent. Choose another to replace it.' : 'No photo yet.') + '</p><label class="btn sm" data-ppick>CHOOSE PHOTO<input type="file" accept="image/*" data-pfile hidden></label></div></div>';
    c.innerHTML = '<p class="who"><b></b><button type="button" class="rmp" data-rmperson>REMOVE</button></p><div class="grid">' +
      box1('name', 'Name', 'text', 80) + box1('email', 'Email', 'email', 120) + '<div class="f"><label for="pp' + n + 'phone">Phone</label>' + telBox('pp' + n + 'phone', ' data-pk="phone"') + '</div>' + more + '</div>';
    ['name', 'email'].forEach(function (p) { c.querySelector('[data-pk=' + p + ']').value = v[p] || ''; });
    telSet(c.querySelector('[data-pk=phone]'), v.phone || '');
    if (x.more) { c.querySelector('[data-pk=links]').value = (v.links || []).join(' '); c.querySelector('[data-pk=bio]').value = v.bio || ''; c.dataset.photo = v.photo ? '1' : ''; }
    box.appendChild(c); renumber(k); return c;
  }
  /* a co-host's photo: cropped round their face here (face-crop.js), sent after the answers (kind = the field's kind, who = their email) */
  form.addEventListener('change', function (e) {
    var inp = e.target; if (!inp.hasAttribute || !inp.hasAttribute('data-pfile')) return;
    var c = inp.closest('.person'), file = inp.files && inp.files[0]; inp.value = ''; if (!file) return;
    var note = c.querySelector('[data-phnote]'), pic = c.querySelector('[data-ppic]');
    note.classList.remove('err'); note.textContent = (window.MBC_FACECROP ? 'Opening ' : 'Shrinking ') + file.name + '…'; busy++;
    (window.MBC_FACECROP ? window.MBC_FACECROP(file, { title: 'Fit their face in the circle' }).then(function (r) { return r ? r.blob : null; }) : window.MBC_SHRINK(file, 1200)).then(function (b) {
      if (!b) { note.textContent = c._pic ? 'Kept the photo you chose before.' : c.dataset.photo === '1' ? 'Photo already sent. Choose another to replace it.' : 'No photo yet.'; return; }
      if (c._pic && c._pic.url) URL.revokeObjectURL(c._pic.url);
      c._pic = { blob: b, url: URL.createObjectURL(b) };
      pic.style.backgroundImage = 'url("' + c._pic.url + '")'; pic.innerHTML = '';
      note.textContent = file.name + ' · ' + kb(b.size) + '. Choose another to replace it.';
    }, function (er) { note.textContent = file.name + ': ' + er.message; note.classList.add('err'); }).then(function () { busy--; });
  });
  $$('[data-addperson]').forEach(function (b) { b.addEventListener('click', function () { var c = addPerson(b.dataset.addperson); if (c) c.querySelector('input').focus(); save(); }); });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-rmperson]'); if (!b) return;
    var box = b.closest('[data-people]'); box.removeChild(b.closest('.person')); renumber(box.dataset.people); save();
  });

  form.addEventListener('focusin', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-cc')) ccLong(e.target); });
  form.addEventListener('mousedown', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-cc')) ccLong(e.target); });
  form.addEventListener('focusout', function (e) {
    var t = e.target; if (!t.hasAttribute) return;
    if (t.hasAttribute('data-cc')) ccShort(t);
    if (t.hasAttribute('data-tel')) telCheck(t);
  });
  form.addEventListener('change', function (e) {
    var t = e.target; if (!t.hasAttribute || !t.hasAttribute('data-cc')) return;
    var inp = t.parentNode.querySelector('[data-tel]'); ccShort(t);
    inp.placeholder = t.value === 'OTHER' ? '+255 712 345 678' : t.value === '91 IN' ? '98765 43210' : '';
    if (inp.value.trim()) telCheck(inp);
  });
  form.addEventListener('input', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-tel')) telCheck(e.target, true); });

  /* ---------- skills: one row each (a typed skill + its level), "+ add", "remove" ---------- */
  var sid = 0;
  function skillRows(k) {
    var x = fieldOf(k), box = $('[data-skills=' + k + ']'), rows = $$('.skill', box);
    rows.forEach(function (r) { r.querySelector('[data-rmskill]').hidden = locked; });
    $('[data-addskill=' + k + ']').hidden = locked || rows.length >= (x.max || 8);
  }
  function addSkill(k, v) {
    var x = fieldOf(k), box = $('[data-skills=' + k + ']'); if (!box || box.children.length >= (x.max || 8)) return;
    v = v || {}; var n = ++sid, r = document.createElement('div'); r.className = 'skill';
    r.innerHTML = '<input class="in" data-sk="skill" maxlength="80" autocomplete="off" placeholder="Skill, e.g. soldering" aria-label="Skill ' + n + '">' +
      '<select class="in" data-sk="level" aria-label="Level for skill ' + n + '"><option value="">Level</option>' + x.levels.map(function (l) { return '<option>' + esc(l) + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="rmp" data-rmskill aria-label="Remove this skill">REMOVE</button>';
    r.querySelector('[data-sk=skill]').value = v.skill || ''; r.querySelector('[data-sk=level]').value = v.level || '';
    box.appendChild(r); skillRows(k); return r;
  }
  $$('[data-addskill]').forEach(function (b) { b.addEventListener('click', function () { var r = addSkill(b.dataset.addskill); if (r) r.querySelector('input').focus(); save(); }); });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-rmskill]'); if (!b) return;
    var box = b.closest('[data-skills]'); box.removeChild(b.closest('.skill')); skillRows(box.dataset.skills); save();
  });
  /* ---------- items: typed one at a time or as "a, b, c", shown as a list of removable chips ---------- */
  var items = {};
  function drawItems(k) {
    var x = fieldOf(k), list = items[k] || [];
    $('[data-items=' + k + ']').innerHTML = list.map(function (t, i) { return '<li><span>' + esc(t) + '</span>' + (locked ? '' : '<button type="button" data-rmitem="' + k + ':' + i + '" aria-label="Remove ' + esc(t) + '">×</button>') + '</li>'; }).join('');
    var full = list.length >= (x.max || 20);
    $('[data-itemin=' + k + ']').disabled = locked || full; $('[data-additem=' + k + ']').hidden = locked || full;
    if (full) $('[data-itemin=' + k + ']').placeholder = (x.max || 20) + ' at most';
  }
  function addItems(k) {
    var x = fieldOf(k), inp = $('[data-itemin=' + k + ']'), list = items[k] = items[k] || [];
    inp.value.split(',').forEach(function (p) { p = p.trim().slice(0, 80); if (p && list.indexOf(p) < 0 && list.length < (x.max || 20)) list.push(p); });
    inp.value = ''; drawItems(k); save();
  }
  $$('[data-additem]').forEach(function (b) { b.addEventListener('click', function () { addItems(b.dataset.additem); $('[data-itemin=' + b.dataset.additem + ']').focus(); }); });
  form.addEventListener('keydown', function (e) {
    var k = e.target.dataset && e.target.dataset.itemin; if (!k) return;
    if (e.key === 'Enter') { e.preventDefault(); addItems(k); }
  });
  form.addEventListener('input', function (e) {   /* a comma finishes an item */
    var k = e.target.dataset && e.target.dataset.itemin; if (k && e.target.value.indexOf(',') >= 0) addItems(k);
  });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-rmitem]'); if (!b) return;
    var p = b.dataset.rmitem.split(':'); (items[p[0]] || []).splice(+p[1], 1); drawItems(p[0]); save();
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
      var o = {}; ['name', 'email'].forEach(function (p) { o[p] = c.querySelector('[data-pk=' + p + ']').value.trim(); });
      o.phone = telGet(c.querySelector('[data-pk=phone]'));
      if (x.more) { o.links = c.querySelector('[data-pk=links]').value.split(/[\s,]+/).filter(Boolean); o.bio = c.querySelector('[data-pk=bio]').value.trim(); o.photo = c.dataset.photo === '1'; }
      return o;
    }).filter(function (o) { return o.name || o.email || o.phone; });
    if (x.t === 'skills') return $$('[data-skills=' + x.k + '] .skill').map(function (r) {
      return { skill: r.querySelector('[data-sk=skill]').value.trim(), level: r.querySelector('[data-sk=level]').value };
    }).filter(function (s) { return s.skill || s.level; });
    if (x.t === 'items') {   /* what's in the list, plus anything typed but not added yet */
      var typed = $('[data-itemin=' + x.k + ']').value.split(',').map(function (p) { return p.trim(); }).filter(Boolean);
      return (items[x.k] || []).concat(typed.filter(function (p) { return (items[x.k] || []).indexOf(p) < 0; }));
    }
    if (x.t === 'phone') return telGet(form[x.k]);
    if (x.t === 'place') { var P = pins[x.k]; return { lat: P.pin ? P.pin[0] : null, lng: P.pin ? P.pin[1] : null, link: form[x.k].value.trim() }; }
    return form[x.k].value;
  }
  function answers() {
    var b = { photos: {} };
    FIELDS.forEach(function (x) { if (x.t === 'photos') b.photos[x.kind] = (had[x.kind] || 0) + (photos[x.kind] || []).length; else if (x.t !== 'info' && x.t !== 'budget') b[x.k] = value(x); });
    /* co-host photos: the ones already sent, plus each card with a new one */
    FIELDS.forEach(function (x) { if (x.t === 'people' && x.kind) b.photos[x.kind] = (had[x.kind] || 0) + $$('[data-people=' + x.k + '] .person').filter(function (c) { return c._pic; }).length; });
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
      if (x.t !== 'textarea') return; var t = form[x.k], c = $('[data-count=' + x.k + ']'), n = t.value.trim().length, min = x.min || 0, mx = x.max || 2000;
      c.classList.toggle('short', n > 0 && n < min);
      c.textContent = n > 0 && n < min ? n + ' characters: at least ' + n0(min) + ' needed (' + (min - n) + ' more)' : n0(n) + ' / ' + n0(mx) + ' characters';
    });
  }
  form.addEventListener('input', counters); counters();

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
  /* a short video clip: MP4, MOV or WebM, sent as it is (photos are shrunk), up to 4 MB */
  var CLIP_MAX = 4 * 1024 * 1024;
  function clipType(f) {
    if (/^video\/(mp4|quicktime|webm)$/.test(f.type)) return f.type;
    var m = /\.(mp4|m4v|mov|webm)$/i.exec(f.name || ''); if (!m || (f.type && !/^video\//.test(f.type))) return /^video\//.test(f.type) ? 'bad' : '';
    return { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }[m[1].toLowerCase()];
  }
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
      return p.busy ? '<div class="th busy">shrinking…</div>' : p.video ?
        '<div class="th vid"><video src="' + p.url + '#t=0.5" muted playsinline preload="metadata"></video><b aria-hidden="true">▶</b><button type="button" data-rm="' + x.kind + ':' + i + '" aria-label="Remove ' + esc(p.name) + '">×</button><small>VIDEO · ' + kb(p.blob.size) + '</small></div>' :
        '<div class="th" style="background-image:url(\'' + p.url + '\')"><button type="button" data-rm="' + x.kind + ':' + i + '" aria-label="Remove ' + esc(p.name) + '">×</button><small>' + kb(p.blob.size) + '</small></div>';
    }).join('');
    var n = list.filter(function (p) { return !p.busy; }).length, all = n + old;
    if (!note.classList.contains('err') || !n) {
      note.classList.remove('err');
      note.textContent = (old ? old + ' already sent, ' + n + ' new. ' : '') + (!all ? 'No photos yet.' : all + ' photo' + (all === 1 ? '' : 's') + (all < (x.min || 1) ? ': add ' + ((x.min || 1) - all) + ' more.' : all >= x.max ? ' (the most you can add).' : '.'));
    }
    addBtn.hidden = locked || all >= x.max;
  }
  function addPhotos(x, files, ready) {
    files = [].slice.call(files || []);
    var list = photos[x.kind] = photos[x.kind] || [], note = noteOf(x.kind);
    if (x.max === 1) { files = files.slice(0, 1); if (files.length) { list.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); }); list.length = 0; } }
    var room = x.max - list.length - (had[x.kind] || 0);
    if (files.length > room) { note.textContent = 'Up to ' + x.max + ' photos: ' + (room > 0 ? 'only the first ' + room + ' were added.' : 'remove one to add another.'); note.classList.add('err'); files = files.slice(0, Math.max(0, room)); }
    files.forEach(function (file) {
      var vt = clipType(file);
      if (vt) {   /* a video clip: sent as it is, so it must already be small */
        var why = !x.video ? 'only photos here.' : vt === 'bad' ? 'send videos as MP4, MOV or WebM.' : file.size > CLIP_MAX ? kb(file.size) + ', over the 4 MB limit. Trim it to about 10 seconds. ' + LONGER : '';
        if (why) { note.textContent = file.name + ': ' + why; note.classList.add('err'); return; }
        var b = file.type === vt ? file : new Blob([file], { type: vt });
        list.push({ name: file.name, blob: b, url: URL.createObjectURL(b), video: true }); drawPhotos(x); return;
      }
      var slot = { name: file.name, busy: true }; list.push(slot); busy++; drawPhotos(x);
      (ready ? Promise.resolve(file) : window.MBC_SHRINK(file, x.edge || 2000)).then(function (b) { slot.blob = b; slot.url = URL.createObjectURL(b); slot.busy = false; },
        function (e) { list.splice(list.indexOf(slot), 1); note.textContent = file.name + ': ' + e.message; note.classList.add('err'); })
        .then(function () { busy--; drawPhotos(x); });
    });
  }
  /* a photo of a person (face: true in forms-config.js): cropped to a square with the face in
     the middle first (face-crop.js), so every face on the website sits the same way */
  function pickPhotos(x, files) {
    var file = files && files[0];
    if (!x.face || !window.MBC_FACECROP || !file || clipType(file)) return addPhotos(x, files);
    var note = noteOf(x.kind); busy++;
    window.MBC_FACECROP(file, { title: 'Fit your face in the circle' }).then(function (r) {
      if (r) addPhotos(x, [new File([r.blob], (file.name || 'photo').replace(/\.[^.]*$/, '') + (r.blob.type === 'image/webp' ? '.webp' : '.jpg'), { type: r.blob.type })], true);
    }, function (e) { note.textContent = file.name + ': ' + e.message; note.classList.add('err'); }).then(function () { busy--; });
  }
  FIELDS.filter(function (x) { return x.t === 'photos'; }).forEach(function (x) {
    $('[data-file=' + x.kind + ']').addEventListener('change', function () { noteOf(x.kind).classList.remove('err'); pickPhotos(x, this.files); this.value = ''; });
    var d = $('[data-drop=' + x.kind + ']');
    d.addEventListener('dragover', function (e) { e.preventDefault(); d.classList.add('over'); });
    d.addEventListener('dragleave', function () { d.classList.remove('over'); });
    d.addEventListener('drop', function (e) { e.preventDefault(); d.classList.remove('over'); pickPhotos(x, e.dataTransfer.files); });
    if (x.face && window.MBC_FACECROP) d.addEventListener('pointerenter', window.MBC_FACECROP.warm, { once: true });
  });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-rm]'); if (!b) return;
    var parts = b.dataset.rm.split(':'), x = FIELDS.filter(function (f) { return f.kind === parts[0]; })[0], p = photos[parts[0]].splice(+parts[1], 1)[0];
    if (p && p.url) URL.revokeObjectURL(p.url); noteOf(parts[0]).classList.remove('err'); drawPhotos(x);
  });

  /* ---------- the typing is kept on this device until it's sent (photos aren't) ---------- */
  var DRAFT = 'mbc-form-' + KEY + (EDIT ? '-' + EDIT : DID ? '-d-' + DID : '');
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
      if (x.t === 'skills') {
        $('[data-skills=' + x.k + ']').innerHTML = '';
        (Array.isArray(v) ? v : []).forEach(function (s) { addSkill(x.k, s); });
        if (!$('[data-skills=' + x.k + ']').children.length) addSkill(x.k);   /* one empty row to start */
        skillRows(x.k); return;
      }
      if (x.t === 'phone') { telSet(form[x.k], v || ''); return; }
      if (x.t === 'items') { items[x.k] = (Array.isArray(v) ? v : []).map(String).slice(0, x.max || 20); $('[data-itemin=' + x.k + ']').value = ''; drawItems(x.k); return; }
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
    $$('[data-addlink], [data-addperson], [data-rmperson], [data-ppick], [data-addskill], [data-rmskill], [data-additem], [data-locate], [data-unpin], #send, .agree', form).forEach(function (b) { b.hidden = true; });
    FIELDS.filter(function (x) { return x.t === 'items'; }).forEach(function (x) { drawItems(x.k); });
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
        editBar('<p><b>' + (b.cohost ? 'A proposal you co-host' : 'Your answers') + '</b> · reference <code>' + esc(b.ref) + '</code> · ' + esc(when) + '.</p><p>' + (b.cohost ? 'You’re named as a co-host, so you can fill in your own card under Co-hosts (links, a few lines, your photo) and change anything else. ' : '') + 'Change anything and press Save changes' +
          (b.closes ? ', until ' + esc(dmy(b.closes)) : '') + '. Photos you’ve sent stay; you can add more. <a href="pass.html#forms">Back to My pass</a></p>');
      } else if (b.shared) {   /* a co-host reading the proposal of the Studio Experiment they host */
        lock();
        editBar('<p><b>Your Studio Experiment’s proposal</b> · reference <code>' + esc(b.ref) + '</code> · ' + esc(when) + '.</p><p>You can read it here because you host this Studio Experiment. It can’t be changed here any more. Need to fix something? <a href="contact.html">Write to us</a> with the reference. <a href="pass.html#hosting">Back to My pass</a></p>');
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

  /* ---------- drafts: save half-done answers on the server, open them again later ---------- */
  /* load Google's box (live site only); in a preview, a note shows where it will be */
  (function () {
    var box = $('#cap'); if (!box) return;
    if (!CAP) {
      if (RECAPTCHA_SITE_KEY && !/(^|\.)makebreakcreate\.xyz$|\.netlify\.app$/.test(location.hostname)) box.innerHTML = '<span class="capnote">On the live site, an \u201cI\u2019m not a robot\u201d box shows here.</span>';
      return;
    }
    window.mbcCapReady = function () {
      try { capId = grecaptcha.render(box, { sitekey: RECAPTCHA_SITE_KEY }); } catch (e) { capId = null; }
    };
    var sc = document.createElement('script');
    sc.src = 'https://www.google.com/recaptcha/api.js?onload=mbcCapReady&render=explicit';
    sc.async = true; sc.defer = true;
    document.head.appendChild(sc);
  })();
  (function () {
    var css = document.createElement('style');
    css.textContent = '.sendrow{display:flex;flex-wrap:wrap;gap:12px;align-items:center}' +
      /* required marks, length limits, photo formats */
      '.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
      '.rq{color:var(--err);font-weight:700;margin-left:2px}.rqkey{font-size:13px;color:var(--ink2);margin:0 0 18px}' +
      '.lim{display:inline-block;font:400 11px \'JetBrains Mono\',monospace;color:var(--ink2);text-transform:none;letter-spacing:.02em;border:1px solid var(--line);padding:0 5px;margin-left:6px;vertical-align:1px}' +
      '.count.short{color:var(--err);font-weight:700}' +
      '.fmt{font-size:12.5px;line-height:1.5;color:var(--ink2);margin:6px 0 0}' +
      /* what still needs fixing: under the question, and the list that stays on screen */
      '.f.bad,.agree.bad{border-left:4px solid var(--err);padding-left:10px}' +
      '.ferr{display:flex;flex-direction:column;gap:2px;margin:6px 0 0;color:var(--err);font-size:13.5px;font-weight:600;line-height:1.4}' +
      '.ferr b{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;background:var(--err);color:#fff;font-size:11px;margin-right:4px;vertical-align:1px}' +
      '.errs{position:sticky;top:var(--stick,72px);z-index:40;max-height:38vh;overflow:auto;box-shadow:0 6px 18px rgba(0,0,0,.12)}' +
      '.errs a{color:inherit;text-decoration:underline;cursor:pointer}' +
      '.errs .eh{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:baseline}.errs .eh b{display:inline;margin:0}.errs .enext{flex:1 1 220px;font-size:14px}' +
      '.errs .eall{font:700 11px \'JetBrains Mono\',monospace;letter-spacing:.05em;background:none;border:2px solid var(--line);color:var(--ink);padding:3px 8px;cursor:pointer}' +
      '.errs ul{margin:8px 0 0}' +
      '.errs.ok{border-color:var(--gr,#00C46A);background:color-mix(in srgb,var(--gr,#00C46A) 10%,var(--card))}' +
      '@media (max-width:640px){.errs{max-height:30vh;font-size:13px;padding:10px 12px}}' +
      '.cap{margin:0 0 16px;min-height:0}.cap:empty{display:none}.cap .capnote{display:inline-block;padding:10px 12px;border:2px dashed var(--line);font-size:13px}' +
      '.dbox{max-width:720px;margin:16px 0 0;border:2px solid var(--line);border-left:6px solid var(--y);background:var(--card);padding:14px 16px;font-size:14.5px;line-height:1.5}' +
      '.dbox p{margin:0 0 8px}.dbox p:last-child{margin:0}.dbox a:not(.btn){text-decoration:underline}.dbox.err{border-left-color:var(--br,#e5484d)}' +
      '.drow{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch;margin:8px 0}.drow .in{flex:1 1 220px;min-width:0;width:auto}' +
      '.dlist{list-style:none;margin:8px 0 0;padding:0}.dlist li{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:0 0 6px}';
    document.head.appendChild(css);
  })();
  function call(name, method, body) {
    var o = { method: method, headers: { Accept: 'application/json' } };
    if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    return fetch(FN + name, o).then(function (r) {
      if ((r.headers.get('content-type') || '').indexOf('json') < 0) return fake(name, method, body);
      return r.json().then(function (b) { return { status: r.status, body: b }; });
    }, function () { return { status: -1, body: { message: 'No connection. Check your internet and try again.' } }; });
  }
  /* a preview with no server: drafts and the login are pretended, kept in this browser only (code 123456) */
  var FAKE = 'mbc-demo-drafts';
  function fakeList() { try { return JSON.parse(localStorage.getItem(FAKE) || '[]'); } catch (e) { return []; } }
  function fakeSet(l) { try { localStorage.setItem(FAKE, JSON.stringify(l)); } catch (e) {} }
  function fake(name, method, body) {
    var ok = function (b) { return { status: 200, body: Object.assign({ ok: true, preview: true }, b) }; }, inn = false;
    try { inn = sessionStorage.getItem('mbc-demo-in') || ''; } catch (e) {}
    if (name === 'send-code') return ok({});
    if (name === 'verify-code') {
      if (body.code !== '123456') return { status: 401, body: { message: 'That code isn’t right. In this preview, use 123456.' } };
      try { sessionStorage.setItem('mbc-demo-in', body.email); } catch (e) {}
      return ok({});
    }
    if (name.indexOf('draft') !== 0) return { status: 0, body: {} };
    if (!inn) return { status: 401, body: { ok: false } };
    var q = new URLSearchParams(name.split('?')[1] || ''), l = fakeList(), mine = l.filter(function (d) { return d.email === inn; });
    if (method === 'GET' && q.get('id')) { var d = mine.filter(function (x) { return x.id === q.get('id'); })[0]; return d ? ok({ id: d.id, form: d.form, data: d.data, at: d.at, closes: F.closes || null, open: true }) : { status: 404, body: { message: 'We couldn’t find this draft under your email.' } }; }
    if (method === 'GET') return ok({ drafts: mine.filter(function (x) { return x.form === q.get('form'); }).map(function (x) { return { id: x.id, form: x.form, name: x.name, at: x.at }; }) });
    if (String(body.data.email || '').toLowerCase() !== inn) return { status: 403, body: { other: true } };
    var at = new Date().toISOString(), id = body.id || Array.from({ length: 16 }, function () { return '0123456789abcdef'[Math.floor(Math.random() * 16)]; }).join('');
    l = l.filter(function (x) { return x.id !== id; });
    l.push({ id: id, form: KEY, email: inn, noun: F.noun, name: String((F.named && body.data[F.named]) || body.data[F.greet] || ''), data: body.data, at: at, closes: F.closes || null, open: true });
    fakeSet(l);
    return ok({ id: id, at: at, email: inn });
  }
  function hm(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }); }
  /* fx.js: sparks when it worked, a shake when it didn't (0 if not loaded) */
  function fx(k, el) { return window.MBCFx && el ? MBCFx[k](el) : 0; }
  function dbox(html, err) { var b = $('#dbox'); b.innerHTML = html; b.classList.toggle('err', !!err); b.hidden = false; fx(err ? 'shake' : 'spark', $('#saveDraft')); }
  function dbar(html) { var b = $('#draftbar'); b.innerHTML = html; b.hidden = false; }
  /* a 6-digit code to the given email, confirmed right here (the same login as My pass); then done() */
  function login(box, lead, email, done) {
    box.innerHTML = '<p>' + lead + '</p><div class="drow"><button class="btn sm y" type="button" data-dl="send">SEND CODE TO ' + esc(email.toUpperCase()) + '</button></div>' +
      '<div class="drow" data-dl="step2" hidden><input class="in" data-dl="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" aria-label="The 6-digit code" placeholder="6-digit code">' +
      '<button class="btn sm y" type="button" data-dl="check">CONFIRM</button></div><p data-dl="msg"></p>';
    box.hidden = false;
    var msg = box.querySelector('[data-dl=msg]');
    function say(t) { msg.textContent = t; }
    function send() {
      say('Sending…');
      call('send-code', 'POST', { email: email, draft: true }).then(function (r) {
        if (r.status !== 200) { say(r.body.message || 'We couldn’t send the code just now. Try again in a minute.'); return; }
        box.querySelector('[data-dl=step2]').hidden = false; say(r.body.preview ? 'PREVIEW: no email is sent on this copy. Use the code 123456.' : 'We’ve emailed a 6-digit code to ' + email + '. It may take a minute; check spam too.');
        box.querySelector('[data-dl=code]').focus();
      });
    }
    function check() {
      var code = box.querySelector('[data-dl=code]').value.replace(/\D/g, '');
      if (code.length !== 6) { say('Enter all 6 digits.'); return; }
      say('Checking…');
      call('verify-code', 'POST', { email: email, code: code }).then(function (r) {
        if (r.status !== 200) { say(r.body.message || 'That code isn’t right.'); return; }
        try { localStorage.setItem('mbc-user', '1'); } catch (e) {}
        done();
      });
    }
    box.querySelector('[data-dl=send]').addEventListener('click', send);
    box.querySelector('[data-dl=check]').addEventListener('click', check);
    /* Enter here mustn't send the whole form */
    box.querySelector('[data-dl=code]').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); check(); } });
  }
  /* once a draft is saved, its email is fixed (the draft lives under it) */
  function fixEmail() {
    if (!form.email) return;
    form.email.readOnly = true; form.email.title = 'This draft is saved under this email, so it can’t be changed here. To use another email, start a new form.';
    form.email.style.cssText = 'background:var(--bg2);color:var(--ink2);cursor:not-allowed';
  }
  /* which saved version the typing on this device started from (so a newer save from another device wins) */
  function base(at) { try { if (at) localStorage.setItem(DRAFT + '-at', at); else return localStorage.getItem(DRAFT + '-at'); } catch (e) {} }
  function draftData() { var b = answers(); delete b.photos; delete b.website; delete b.consent; return b; }
  var saving = false;
  function saveDraft() {
    if (saving) return;
    var email = form.email ? form.email.value.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/.test(email)) {
      dbox('<p><b>Fill in your email first.</b> The draft is saved under the email in the form, and you’ll use it to log in and finish it later.</p>', true);
      if (form.email) { form.email.setAttribute('aria-invalid', 'true'); form.email.focus(); }
      return;
    }
    if (form.email) form.email.removeAttribute('aria-invalid');
    var btn = $('#saveDraft'); saving = true; btn.disabled = true; btn.textContent = 'SAVING…';
    call('draft', 'POST', { form: KEY, id: DID || undefined, data: draftData() }).then(function (r) {
      saving = false; btn.disabled = false; btn.textContent = 'SAVE DRAFT';
      if (r.status === 503) { dbox('<p>Drafts aren’t switched on yet. Your typing is still kept on this device.</p>', true); return; }
      if (r.status === 401 || (r.status === 403 && r.body.other)) {   /* not logged in, or logged in as someone else: confirm the form's email */
        login($('#dbox'), '<b>Confirm your email to save this draft.</b> We’ll email a 6-digit code to ' + esc(email) + ', the email in the form. Use it later to log in on My pass and finish the form.', email, saveDraft);
        $('#dbox').classList.remove('err'); return;
      }
      if (r.status === 404 && DID) { DID = ''; return saveDraft(); }   /* sent or deleted elsewhere: save it as a new draft */
      if (r.status !== 200) { dbox('<p>' + esc(r.body.message || 'We couldn’t save the draft just now. Try again in a minute.') + '</p>', true); return; }
      if (!DID) {   /* this typing now belongs to the saved draft */
        try { localStorage.removeItem(DRAFT); } catch (e) {}
        DRAFT = 'mbc-form-' + KEY + '-d-' + r.body.id; save();
      }
      DID = r.body.id; base(r.body.at); fixEmail();
      try { history.replaceState(null, '', location.pathname + '?draft=' + DID); } catch (e) {}
      dbox('<p><b>Draft saved' + (hm(r.body.at) ? ' at ' + esc(hm(r.body.at)) : '') + '.</b> To finish it later, on this or any device, log in on <a href="pass.html#drafts">My pass</a> with ' + esc(r.body.email || 'your email') +
        ' and open it under Your drafts. Press Save draft again whenever you change something. Photos and videos aren’t kept in a draft: add them just before you send.</p>' +
        (r.body.preview ? '<p class="kick">PREVIEW: saved only in this browser, nothing went to the server.</p>' : ''));
    });
  }
  if (!EDIT) {
    $('#saveDraft').addEventListener('click', saveDraft);
    if (DID) {   /* opening a saved draft */
      dbar('<p>Opening your draft…</p>');
      call('draft?id=' + DID, 'GET').then(function (r) {
        var b = r.body || {};
        if (r.status === 503) { dbar('<p>Drafts aren’t switched on yet.</p>'); return; }
        if (r.status === 401) { dbar('<p><b>Log in to open your draft.</b> Use the email you saved it with.</p><p><a class="btn sm y" href="pass.html#drafts">LOG IN ON MY PASS</a></p>'); return; }
        if (r.status !== 200) {
          DID = ''; try { history.replaceState(null, '', location.pathname); } catch (e) {}
          dbar('<p>' + esc(b.message || 'We couldn’t open this draft just now.') + ' <a href="pass.html#drafts">See your drafts on My pass</a></p>'); return;
        }
        var local = null; try { local = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch (e) {}
        if (local && base() !== b.at) local = null;   /* saved since from another device: that version wins */
        fill(local || b.data); base(b.at); save();
        if (form.email) { form.email.value = b.data.email || form.email.value; fixEmail(); }
        if (!b.open) { dbar('<p><b>Your draft</b> · saved ' + esc(dmy(String(b.at).slice(0, 10))) + '.</p><p>This form closed' + (b.closes ? ' on ' + esc(dmy(b.closes)) : '') + ', so it can’t be sent any more. <a href="pass.html#drafts">Back to My pass</a></p>'); return; }
        dbar('<p><b>Your draft</b> · saved ' + esc(dmy(String(b.at).slice(0, 10))) + ' at ' + esc(hm(b.at)) + '.</p><p>Finish it and press ' + esc(F.page.send) + ', or press Save draft to keep your changes for later. Photos and videos aren’t kept in a draft, so add them before you send. <a href="pass.html#drafts">Back to My pass</a></p>');
      });
    } else {
      /* logged in with drafts of this form? offer them */
      var on = false; try { on = !!localStorage.getItem('mbc-user'); } catch (e) {}
      if (on) call('draft?form=' + KEY, 'GET').then(function (r) {
        var list = (r.status === 200 && r.body.drafts) || []; if (!list.length) return;
        dbar('<p><b>You have ' + (list.length === 1 ? 'a saved draft' : list.length + ' saved drafts') + ' of this form.</b> Continue one, or fill in a new one below.</p><ul class="dlist">' + list.map(function (d) {
          return '<li><a class="btn sm y" href="?draft=' + encodeURIComponent(d.id) + '">CONTINUE</a><span>' + esc(d.name || 'Untitled draft') + ' · saved ' + esc(dmy(String(d.at).slice(0, 10))) + '</span></li>';
        }).join('') + '</ul>');
      });
    }
  }

  /* ---------- errors ---------- */
  /* ---------- what still needs fixing: under each question, and in a list that stays on screen ----------
     list: the messages; map: question key → its messages (from API.check or the server).
     '_cap' is the "I'm not a robot" box and 'consent' the tick box at the end.
     After a Send that didn't go through, the answers are checked again as people type, and the
     list shrinks as each thing is fixed. */
  var live = false, allOpen = false;
  function boxOf(k) { return k === 'consent' ? form.querySelector('.agree') : k === '_cap' ? $('#cap') : form.querySelector('.f[data-k="' + k + '"]'); }
  function ctrlOf(k) {
    if (k === 'consent') return form.consent;
    if (k === '_cap') return null;
    var x = fieldOf(k) || {};
    return form.querySelector('#f-' + k) || form.querySelector('[data-links="' + k + '"] input') || form.querySelector('[data-people="' + k + '"] input') ||
      form.querySelector('[data-skills="' + k + '"] input') || form.querySelector('[name="' + k + '"]') || (x.kind ? form.querySelector('[data-file="' + x.kind + '"]') : null);
  }
  function keyOf(msg, map) { for (var k in map) if (map[k].indexOf(msg) >= 0) return k; return ''; }
  function seen(k) { var b = k && boxOf(k); return b && !b.hidden && !b.closest('[hidden]') ? b : null; }
  function showErrors(list, map, how) {
    var box = $('#errs'); map = map || {};
    $$('.ferr', form).forEach(function (p) { p.remove(); });
    $$('.bad', form).forEach(function (b) { b.classList.remove('bad'); });
    $$('[aria-invalid]', form).forEach(function (x) { x.removeAttribute('aria-invalid'); });
    $$('[data-errdesc]', form).forEach(function (x) { var d = x.getAttribute('data-errdesc'); if (d) x.setAttribute('aria-describedby', d); else x.removeAttribute('aria-describedby'); x.removeAttribute('data-errdesc'); });
    box.classList.remove('ok');
    if (!list.length) { box.hidden = true; return; }
    Object.keys(map).forEach(function (k) {
      var b = seen(k); if (!b || !map[k].length) return;
      b.classList.add('bad');
      var p = document.createElement('p'); p.className = 'ferr'; p.id = 'e-' + k;
      p.innerHTML = map[k].map(function (m) { return '<span><b aria-hidden="true">!</b> ' + esc(m) + '</span>'; }).join('');
      if (k === 'consent') b.parentNode.insertBefore(p, b.nextSibling); else b.appendChild(p);
      var c = ctrlOf(k);
      if (c) { var had = c.getAttribute('aria-describedby') || ''; c.setAttribute('aria-invalid', 'true'); c.setAttribute('data-errdesc', had); c.setAttribute('aria-describedby', (had + ' e-' + k).trim()); }
    });
    var first = '';
    list.forEach(function (m) { var k = keyOf(m, map); if (!first && seen(k)) first = k; });
    /* compact, so it can stay on screen: how many, the next one, and the whole list on demand */
    function item(m) { var k = keyOf(m, map); return seen(k) ? '<a href="#e-' + k + '" data-go="' + esc(k) + '">' + esc(m) + '</a>' : esc(m); }
    box.innerHTML = '<div class="eh"><b>Still to fix: ' + list.length + '</b><span class="enext">' + (list.length > 1 ? 'Next: ' : '') + item(list[0]) + '</span>' +
      (list.length > 1 ? '<button type="button" class="eall" aria-expanded="' + allOpen + '">' + (allOpen ? 'HIDE LIST' : 'SHOW ALL ' + list.length) + '</button>' : '') + '</div>' +
      (list.length > 1 ? '<ul' + (allOpen ? '' : ' hidden') + '>' + list.map(function (m) { return '<li>' + item(m) + '</li>'; }).join('') + '</ul>' : '');
    box.hidden = false;
    if (how === 'live') return;
    var wait = fx('shake', $('#send'));   /* let them see the Send button shake, then go to the first question to fix */
    setTimeout(function () { goTo(first); }, wait);
  }
  function goTo(k) {
    var b = seen(k), box = $('#errs');
    var how = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (!b) { box.focus({ preventScroll: true }); window.scrollTo({ top: Math.max(0, scrollY + box.getBoundingClientRect().top - 90), behavior: how }); return; }
    /* just below the top bar and the list of things to fix, which both stay on screen */
    var t = document.querySelector('.top'), cover = (t ? t.offsetHeight : 0) + (box.hidden ? 0 : box.offsetHeight) + 24;
    window.scrollTo({ top: Math.max(0, scrollY + b.getBoundingClientRect().top - cover), behavior: how });
    var c = ctrlOf(k); if (c && c.focus) c.focus({ preventScroll: true });
  }
  function stick() { var t = document.querySelector('.top'); form.style.setProperty('--stick', ((t ? t.offsetHeight : 0) + 8) + 'px'); }
  stick(); window.addEventListener('resize', stick);
  $('#errs').addEventListener('click', function (e) {
    var all = e.target.closest('.eall');
    if (all) { allOpen = !allOpen; var ul = $('#errs ul'); if (ul) ul.hidden = !allOpen; all.setAttribute('aria-expanded', allOpen); all.textContent = allOpen ? 'HIDE LIST' : 'SHOW ALL ' + $$('#errs li').length; return; }
    var a = e.target.closest('[data-go]'); if (!a) return; e.preventDefault(); goTo(a.getAttribute('data-go'));
  });
  /* after a Send that didn't go through: check again as they type, and keep the list current */
  var relook = null;
  function recheck() {
    if (!live || sent) return;
    var c = API.check(KEY, answers());
    if (c.errors.length) { showErrors(c.errors, c.fields, 'live'); return; }
    showErrors([]);
    var box = $('#errs'); box.classList.add('ok'); box.hidden = false;
    box.innerHTML = '<b>All fixed.</b> Press ' + esc(EDIT ? 'SAVE CHANGES' : F.page.send) + ' when you’re ready.';
  }
  ['input', 'change'].forEach(function (ev) { form.addEventListener(ev, function () { clearTimeout(relook); relook = setTimeout(recheck, 300); }); });

  /* ---------- sending: the words first, then each photo ---------- */
  var demo = false, sent = null;
  function post(body) {
    if (demo) return Promise.resolve({ status: 200, body: { ok: true, id: EDIT || F.ref + '-PREVIEW1', upload: Object.keys(body.photos).some(function (k) { return body.photos[k] > (had[k] || 0); }) ? { exp: 0, sig: '' } : null } });
    return fetch(FN + 'submit-form?form=' + KEY + (EDIT ? '&edit=' + EDIT : '') + (DID ? '&draft=' + DID : ''), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      if ((r.headers.get('content-type') || '').indexOf('json') < 0) return { status: 0, body: {} };
      return r.json().then(function (b) { return { status: r.status, body: b }; });
    }, function () { return { status: -1, body: { message: 'No connection. Check your internet and press Send again.' } }; });
  }
  function upload(p) {
    if (demo) return new Promise(function (ok) { setTimeout(function () { ok({ status: 200, body: { ok: true } }); }, 180); });
    var u = sent.upload, q = '?id=' + encodeURIComponent(sent.id) + '&exp=' + u.exp + '&sig=' + u.sig + '&kind=' + p.kind + (p.who ? '&who=' + encodeURIComponent(p.who) : '');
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
    showErrors(c.errors, c.fields); if (c.errors.length) { live = true; return; }
    if (CAP && !sent) {   /* the answers aren't saved yet: they need the tick */
      var tick = capId !== null && window.grecaptcha ? grecaptcha.getResponse(capId) : '';
      if (!tick) { live = false; var cm = capId === null ? 'The "I\u2019m not a robot" box hasn\u2019t loaded. Check your connection and reload the page; what you typed is kept as a draft on this device.' : 'Tick "I\u2019m not a robot" just above the Send button, then press Send again.'; showErrors([cm], { _cap: [cm] }); return; }
      body.captcha = tick;
    }
    var btn = $('#send'); btn.disabled = true; btn.textContent = 'SENDING…';
    /* the photos to upload (fixed once the answers are saved, so a retry only resends the missing ones) */
    if (!sent) { queue = []; Object.keys(photos).forEach(function (k) { if (c.photos[k]) photos[k].forEach(function (p) { queue.push({ kind: k, blob: p.blob, name: (p.video ? 'video ' : 'photo ') + (queue.length + 1) }); }); });
      FIELDS.forEach(function (x) {
        if (x.t === 'people' && x.kind) $$('[data-people=' + x.k + '] .person').forEach(function (cd) {
          if (cd._pic) queue.push({ kind: x.kind, who: cd.querySelector('[data-pk=email]').value.trim().toLowerCase(), blob: cd._pic.blob, name: 'the photo of ' + (cd.querySelector('[data-pk=name]').value.trim() || 'a co-host') });
        });
      }); }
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
        if (CAP && capId !== null && window.grecaptcha) { try { grecaptcha.reset(capId); } catch (e) {} }   /* a tick works once */
        btn.disabled = false; btn.textContent = EDIT ? 'SAVE CHANGES' : F.page.send; $('#prog').hidden = true;
        var sl = r.body.errors || [r.body.message || 'Something went wrong. Press Send again.'];
        showErrors(sl, r.body.captcha ? { _cap: sl } : r.body.fields); if (r.body.fields) live = true; return;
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
      if (!finish.sparked) { finish.sparked = true; var w = fx('spark', btn); if (w) return setTimeout(function () { finish(failed); }, w); }   /* sparks, then the thank-you */
      try { localStorage.removeItem(DRAFT); localStorage.removeItem(DRAFT + '-at'); } catch (e) {}
      if (DID && demo) fakeSet(fakeList().filter(function (x) { return x.id !== DID; }));
      if (DID) { DID = ''; try { history.replaceState(null, '', location.pathname); } catch (e) {} }   /* the server deleted the draft */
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
      if (!EDIT && window.MBCFeedback) MBCFeedback.show($('#doneCard'), { t: sent.fb, ref: sent.id, kind: 'form', name: c.data[F.greet], email: c.data.email });
      $('#doneCard').focus(); window.scrollTo(0, 0);
    }
  });
})();
