/* Ask MBC: the chat button at the bottom right of every public page.
   It sends the visitor's questions to netlify/functions/chat.mjs, which asks Claude (Anthropic)
   to answer from what this website says. The chat is kept in this browser tab only
   (sessionStorage) and goes away when the tab closes. Include on a page with:
     <script src="chat.js" defer></script>
   Not on team pages. */
(function () {
  if (window.__mbcChat) return; window.__mbcChat = 1;
  var URL_ = '/.netlify/functions/chat', KEY = 'mbc-chat', MAX = 40;
  var page = (location.pathname.split('/').pop() || 'index.html');

  /* a few starting questions, by page */
  var FORMS = { 'apply.html': 1, 'host.html': 1, 'nominate.html': 1, 'speak.html': 1, 'volunteer.html': 1, 'market.html': 1, 'partner.html': 1 };
  var START = FORMS[page] ? ['When does this form close?', 'What happens after I send it?', 'Can I change my answers later?']
    : page === 'tickets.html' ? ['Which pass is right for me?', 'What does a Resident pass include?', 'Can I get a refund?']
    : page === 'pass.html' ? ['How do I pick my Studio Experiments?', 'How do I log in?', 'Can I change a name on a pass?']
    : ['What is Make Break Create?', 'Which pass should I get?', 'How do I propose a Studio Experiment?'];

  var css = [
    '.mc-btn{position:fixed;right:18px;bottom:calc(18px + var(--mc-lift,0px));z-index:60;display:flex;align-items:center;gap:8px;padding:11px 20px 11px 16px;border-radius:999px;background:var(--y,#FFD60A);color:#0D0D12;border:2px solid #0D0D12;box-shadow:4px 4px 0 #0D0D12;font:700 14px/1 "JetBrains Mono",ui-monospace,monospace;letter-spacing:.02em;cursor:pointer;transition:bottom .2s;transform-origin:50% 100%}',
    /* a jiggle while the mouse is over it, and one bounce 10 seconds after the page opens (mc-hi) */
    '.mc-btn:hover{animation:mc-jig .5s ease-in-out}',
    '.mc-btn.mc-hi{animation:mc-bounce 1.1s cubic-bezier(.3,0,.4,1)}',
    '@keyframes mc-jig{0%,100%{transform:rotate(0)}20%{transform:rotate(-7deg)}40%{transform:rotate(6deg)}60%{transform:rotate(-4deg)}80%{transform:rotate(2deg)}}',
    '@keyframes mc-bounce{0%,100%{transform:translateY(0)}20%{transform:translateY(-22px)}38%{transform:translateY(0) scale(1.06,.94)}52%{transform:translateY(-10px)}66%{transform:translateY(0) scale(1.03,.97)}78%{transform:translateY(-4px)}90%{transform:translateY(0)}}',
    '.mc-btn:focus-visible,.mc-x:focus-visible,.mc-send:focus-visible,.mc-chip:focus-visible{outline:3px solid var(--or,#FF7A00);outline-offset:2px}',
    '.mc-btn svg{width:24px;height:24px;flex:none}',
    '.mc-btn[hidden],.mc-box[hidden],.mc-chips[hidden]{display:none}',
    '.mc-box{position:fixed;right:18px;bottom:calc(18px + var(--mc-lift,0px));z-index:61;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 110px));display:flex;flex-direction:column;background:var(--card,#FAFAF6);color:var(--ink,#0D0D12);border:2px solid var(--line,#1A1A20);box-shadow:6px 6px 0 var(--sh,#1A1A20);font:400 14px/1.5 Inter,system-ui,sans-serif}',
    '.mc-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;background:var(--y,#FFD60A);color:#0D0D12;border-bottom:2px solid var(--line,#1A1A20)}',
    '.mc-hd b{font:800 15px/1 Unbounded,system-ui,sans-serif;letter-spacing:.02em}',
    '.mc-hd small{display:block;font:500 11px/1.3 "JetBrains Mono",ui-monospace,monospace;margin-top:4px}',
    '.mc-x,.mc-new{background:transparent;border:2px solid #0D0D12;color:#0D0D12;font:700 11px/1 "JetBrains Mono",monospace;padding:6px 8px;cursor:pointer}',
    '.mc-log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px}',
    '.mc-m{max-width:88%;padding:9px 12px;border:2px solid var(--line,#1A1A20);word-wrap:break-word;overflow-wrap:anywhere}',
    '.mc-m p{margin:0 0 6px}.mc-m p:last-child{margin:0}.mc-m ul{margin:4px 0 6px 18px;padding:0}',
    '.mc-m a{color:inherit;text-decoration:underline;text-underline-offset:2px;font-weight:600}',
    '.mc-u{align-self:flex-end;background:var(--bar,#1A1A20);color:var(--bar-ink,#F2F2EC);border-color:var(--bar,#1A1A20)}',
    '.mc-a{align-self:flex-start;background:var(--bg,#F3F3EE)}',
    '.mc-err{border-color:var(--or,#FF7A00)}',
    '.mc-dots::after{content:"…";animation:mc-b 1s steps(3,end) infinite}@keyframes mc-b{0%{content:"."}33%{content:".."}66%{content:"..."}}',
    '.mc-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px}',
    '.mc-chip{background:transparent;color:inherit;border:1.5px solid var(--line,#1A1A20);padding:6px 9px;font:500 12px/1.3 Inter,system-ui,sans-serif;cursor:pointer;text-align:left}',
    '.mc-chip:hover{background:var(--y,#FFD60A);color:#0D0D12}',
    '.mc-ft{border-top:2px solid var(--line,#1A1A20);padding:10px}',
    '.mc-f{display:flex;gap:8px}',
    '.mc-in{flex:1;min-width:0;resize:none;max-height:120px;padding:9px 10px;border:2px solid var(--line,#1A1A20);background:var(--card,#fff);color:inherit;font:400 14px/1.4 Inter,system-ui,sans-serif}',
    '.mc-send{padding:0 14px;background:var(--y,#FFD60A);color:#0D0D12;border:2px solid #0D0D12;font:700 12px/1 "JetBrains Mono",monospace;cursor:pointer}',
    '.mc-send[disabled]{opacity:.5;cursor:default}',
    '.mc-note{margin:8px 2px 0;font:400 11px/1.4 Inter,system-ui,sans-serif;color:var(--ink2,#50505C)}',
    '@media (max-width:560px){.mc-box{right:0;left:0;bottom:0;width:100%;height:calc(100% - 56px);max-height:none;box-shadow:none;border-width:2px 0 0}.mc-btn{right:12px;bottom:calc(12px + var(--mc-lift,0px))}}',
    /* on a computer, hovering over the button grows a small preview of the chat out of it (mc-peek) */
    '.mc-peek{display:none}',
    '@media (hover:hover) and (min-width:561px){.mc-peek{display:block;position:fixed;right:18px;bottom:calc(76px + var(--mc-lift,0px));z-index:59;width:290px;pointer-events:none;background:var(--card,#FAFAF6);color:var(--ink,#0D0D12);border:2px solid var(--line,#1A1A20);box-shadow:5px 5px 0 var(--sh,#1A1A20);font:400 13px/1.45 Inter,system-ui,sans-serif;opacity:0;transform:translateY(10px) scale(.85);transform-origin:100% 100%;transition:opacity .18s ease,transform .22s cubic-bezier(.2,.9,.3,1.25);transition-delay:0s}'
    + '.mc-btn:hover+.mc-peek,.mc-btn:focus-visible+.mc-peek{opacity:1;transform:none;transition-delay:.12s}'
    + '.mc-btn[hidden]+.mc-peek{display:none}'
    + '.mc-peek .mc-hd{padding:9px 12px}.mc-peek .mc-hd b{font-size:13px}'
    + '.mc-peek-b{padding:10px 12px;display:flex;flex-direction:column;gap:6px}'
    + '.mc-peek-b .mc-m{max-width:100%;padding:7px 10px;font-size:13px}'
    + '.mc-peek-b .mc-chip{font-size:11.5px;padding:5px 8px;align-self:flex-start}'
    + '.mc-peek-in{margin:2px 12px 12px;padding:7px 10px;border:2px solid var(--line,#1A1A20);color:var(--ink2,#50505C);font-size:12px}}',
    '@media print{.mc-btn,.mc-box,.mc-peek{display:none}}',
    '@media (prefers-reduced-motion:reduce){.mc-peek{transform:none!important;transition:opacity .15s!important}.mc-btn,.mc-btn:hover,.mc-btn.mc-hi{transition:none;animation:none}.mc-dots::after{animation:none}}'
  ].join('\n');
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="M4 4h16v12H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>';
  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'mc-btn'; btn.setAttribute('aria-haspopup', 'dialog');
  btn.innerHTML = ICON + '<span>Ask anything!</span>';
  var box = document.createElement('div');
  box.className = 'mc-box'; box.hidden = true;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Ask MBC: questions about passes and forms');
  box.innerHTML =
    '<div class="mc-hd"><div><b>Ask MBC</b><small>Passes, Studio Experiments, forms</small></div>' +
      '<div><button type="button" class="mc-new" title="Start a new chat">NEW</button> <button type="button" class="mc-x" aria-label="Close the chat">✕</button></div></div>' +
    '<div class="mc-log" aria-live="polite"></div>' +
    '<div class="mc-chips"></div>' +
    '<div class="mc-ft"><form class="mc-f"><label for="mc-in" class="mc-sr" style="position:absolute;left:-9999px">Your question</label>' +
      '<textarea id="mc-in" class="mc-in" rows="1" maxlength="1000" placeholder="Ask a question…"></textarea>' +
      '<button type="submit" class="mc-send">SEND</button></form>' +
      '<p class="mc-note">Answers come from an AI (Claude) reading this website, and can be wrong: check the page it links to. Don\'t type payment details or passwords.</p></div>';
  /* the hover preview: what the chat will look like, not clickable itself */
  var peek = document.createElement('div');
  peek.className = 'mc-peek'; peek.setAttribute('aria-hidden', 'true');
  peek.innerHTML = '<div class="mc-hd"><div><b>Ask MBC</b><small>Passes, Studio Experiments, forms</small></div></div>' +
    '<div class="mc-peek-b"><div class="mc-m mc-a">Hi! Ask me about passes, Studio Experiments, The Festival or the forms.</div>' +
    START.slice(0, 2).map(function (q) { return '<span class="mc-chip">' + q.replace(/[&<>]/g, '') + '</span>'; }).join('') + '</div>' +
    '<div class="mc-peek-in">Ask a question…</div>';
  document.body.appendChild(btn); document.body.appendChild(peek); document.body.appendChild(box);

  var log = box.querySelector('.mc-log'), chips = box.querySelector('.mc-chips'), form = box.querySelector('.mc-f'),
    input = box.querySelector('.mc-in'), send = box.querySelector('.mc-send');
  var msgs = load(), busy = false;

  function load() { try { var v = JSON.parse(sessionStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.slice(-MAX) : []; } catch (e) { return []; } }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-MAX))); } catch (e) {} }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]; }); }
  /* a small, safe Markdown: **bold**, [links](page.html or https://…), lists, paragraphs */
  function inline(s) {
    return esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (a, t, h) {
        h = h.replace(/&amp;/g, '&');
        var ok = /^[a-z0-9-]+\.html(#[\w-]+)?$/i.test(h) || /^#[\w-]+$/.test(h) || /^https:\/\/[^\s"'<>]+$/.test(h) || /^mailto:[^\s"'<>@]+@[^\s"'<>]+$/.test(h);
        if (!ok) return t;
        var ext = /^https:/.test(h);
        return '<a href="' + esc(h) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' + t + '</a>';
      })
      .replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.-]+[a-z])/gi, function (a, p, m) { return p + '<a href="mailto:' + m + '">' + m + '</a>'; });
  }
  function md(text) {
    var out = [], list = null;
    String(text).split('\n').forEach(function (line) {
      var m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
      if (m) { if (!list) { list = []; } list.push('<li>' + inline(m[1]) + '</li>'); return; }
      if (list) { out.push('<ul>' + list.join('') + '</ul>'); list = null; }
      if (line.trim()) out.push('<p>' + inline(line.trim()) + '</p>');
    });
    if (list) out.push('<ul>' + list.join('') + '</ul>');
    return out.join('');
  }

  function bubble(role, text, cls) {
    var d = document.createElement('div');
    d.className = 'mc-m ' + (role === 'user' ? 'mc-u' : 'mc-a') + (cls ? ' ' + cls : '');
    if (role === 'user') d.textContent = text; else d.innerHTML = md(text);
    log.appendChild(d); log.scrollTop = log.scrollHeight;
    return d;
  }
  function draw() {
    log.innerHTML = '';
    if (!msgs.length) bubble('assistant', 'Hi! I can help with passes, Studio Experiments, The Festival and the forms on this site. What would you like to know?');
    msgs.forEach(function (m) { bubble(m.role, m.content); });
    chips.innerHTML = '';
    chips.hidden = msgs.length > 0;
    START.forEach(function (q) {
      var c = document.createElement('button'); c.type = 'button'; c.className = 'mc-chip'; c.textContent = q;
      c.addEventListener('click', function () { ask(q); });
      chips.appendChild(c);
    });
  }

  function open() { box.hidden = false; btn.hidden = true; draw(); setTimeout(function () { input.focus(); }, 30); }
  function close() { box.hidden = true; btn.hidden = false; btn.focus(); }
  btn.addEventListener('click', open);
  /* one bounce after 10 seconds on the page, to be noticed (not if the chat is open) */
  setTimeout(function () {
    if (btn.hidden) return;
    btn.classList.add('mc-hi');
    btn.addEventListener('animationend', function end(e) { if (e.animationName === 'mc-bounce') { btn.classList.remove('mc-hi'); btn.removeEventListener('animationend', end); } });
  }, 10000);
  box.querySelector('.mc-x').addEventListener('click', close);
  box.querySelector('.mc-new').addEventListener('click', function () { if (busy) return; msgs = []; save(); draw(); input.focus(); });
  box.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit')); } });
  input.addEventListener('input', function () { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; });
  form.addEventListener('submit', function (e) { e.preventDefault(); ask(input.value); });

  function ask(q) {
    q = String(q || '').trim();
    if (!q || busy) return;
    busy = true; send.disabled = true; chips.hidden = true;
    input.value = ''; input.style.height = 'auto';
    msgs.push({ role: 'user', content: q }); save();
    bubble('user', q);
    var a = bubble('assistant', '', 'mc-dots'), text = '';
    function fail(m) { a.className = 'mc-m mc-a mc-err'; a.innerHTML = md(m); }
    function done() { busy = false; send.disabled = false; }
    fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: msgs.slice(-12), page: page }) })
      .then(function (r) {
        var type = r.headers.get('Content-Type') || '';
        if (!r.ok || type.indexOf('ndjson') < 0) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            msgs.pop(); save();
            fail((j && j.message) || 'The helper isn\'t answering right now. Try again in a minute, or write to info@makersasylum.com.');
          });
        }
        var rd = r.body.getReader(), dec = new TextDecoder(), buf = '', err = '';
        function line(l) {
          if (!l.trim()) return;
          var o; try { o = JSON.parse(l); } catch (e) { return; }
          if (o.t) { text += o.t; a.className = 'mc-m mc-a'; a.innerHTML = md(text); log.scrollTop = log.scrollHeight; }
          if (o.error) err = o.error;
        }
        function pump() {
          return rd.read().then(function (x) {
            if (x.done) {
              line(buf);
              if (text) { msgs.push({ role: 'assistant', content: text }); save(); }
              else { msgs.pop(); save(); fail(err || 'The helper isn\'t answering right now. Try again in a minute.'); }
              if (err && text) { var n = document.createElement('p'); n.className = 'mc-note'; n.textContent = err; a.appendChild(n); }
              return;
            }
            buf += dec.decode(x.value, { stream: true });
            var parts = buf.split('\n'); buf = parts.pop();
            parts.forEach(line);
            return pump();
          });
        }
        return pump();
      })
      .catch(function () { msgs.pop(); save(); fail('Couldn\'t reach the helper. Check your connection and try again.'); })
      .then(done, done);
  }

  /* keep clear of a bar fixed to the bottom of the page (the tickets page's checkout bar) */
  function lift() {
    var bar = document.querySelector('.bar'), h = 0;
    if (bar) {
      var r = bar.getBoundingClientRect(), cs = getComputedStyle(bar);
      if (cs.position === 'fixed' && cs.display !== 'none' && r.bottom >= innerHeight - 2 && r.height < innerHeight / 3 && r.top < innerHeight) h = Math.max(0, innerHeight - r.top);
    }
    document.documentElement.style.setProperty('--mc-lift', Math.round(h) + 'px');
  }
  if (document.querySelector('.bar')) { lift(); addEventListener('scroll', lift, { passive: true }); addEventListener('resize', lift); setInterval(lift, 600); }
})();
