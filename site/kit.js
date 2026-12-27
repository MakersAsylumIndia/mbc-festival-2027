/* Small shared helpers for the browse pages (Studio Experiments, Speakers, Programme):
   icons, safe text, photos through Netlify's image service, the light/dark switch, and
   MBC_BROWSE, which shows one item at a time with a list to jump between them. */
(function (root) {
  var ICON = {
    cut: '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.1 15.9 18 4M15.9 15.9 6 4"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="1"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    tent: '<path d="M3 20 12 4l9 16z"/><path d="M12 20l-3-6h6z"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M12 13v4M8 21h8M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/>',
    needle: '<path d="M5 19 19 5"/><circle cx="16.5" cy="7.5" r="1.2"/><path d="M5 19c-3-1-2-6 2-5s6-2 3-6"/>',
    pot: '<path d="M7 4h10M8.5 4c0 3-3.5 4-3.5 9a7 7 0 0 0 14 0c0-5-3.5-6-3.5-9"/><path d="M5.5 12h13"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c3 0 5 1.6 5 5"/>',
    store: '<path d="M3 9l2-5h14l2 5"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/>',
    music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    home: '<path d="M3 11 12 4l9 7v9H3z"/><path d="M9 20v-6h6v6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    check: '<path d="M4 12.5 9.5 18 20 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    food: '<path d="M6 3v8a2 2 0 0 0 4 0V3M8 11v10M16 21V3c-2 1-3 4-3 7h3"/>',
    walk: '<circle cx="13" cy="4" r="2"/><path d="M9 21l3-7 3 3v4M7 12l3-4 4 1 2 3"/>',
    /* an artist's palette: "print" in Airtable's Icon list (printmaking and other art) */
    print: '<path d="M12 3a9 9 0 0 0 0 18c1.5 0 2.2-1 2-2.2-.3-1.6.6-2.8 2.2-2.8H18a3 3 0 0 0 3-3c0-5.6-4-10-9-10z"/><circle cx="7.5" cy="12" r="1"/><circle cx="10" cy="7.8" r="1"/><circle cx="15" cy="7.8" r="1"/><circle cx="17.5" cy="11.5" r="1"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="1"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>'
  };
  function ic(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (ICON[n] || ICON.wrench) + '</svg>'; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /* paragraphs: blank lines split them, single line breaks stay */
  function paras(t, cls) {
    return String(t || '').trim().split(/\n\s*\n/).filter(Boolean).map(function (p) {
      return '<p' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }
  /* our own photo copies go through Netlify's image service (smaller, WebP); the plain address is the fallback */
  function picSrc(src, w) {
    return /^\/residency-photo\/att[A-Za-z0-9]+(-c\d+)?$/.test(src || '') ? '/.netlify/images?url=' + encodeURIComponent(src) + '&w=' + w + '&fm=webp&q=80' : src;
  }
  function pic(src, w, alt, extra) {
    if (!src) return '';
    var fast = picSrc(src, w);
    return '<img src="' + esc(fast) + '"' + (fast !== src ? ' onerror="this.onerror=null;this.src=\'' + esc(src) + '\'"' : '') + ' alt="' + esc(alt || '') + '"' + (extra || '') + '>';
  }
  function initials(n) { return String(n || '?').split(/\s+/).map(function (w) { return w[0] || ''; }).join('').slice(0, 2).toUpperCase(); }
  /* a link's text: the site's name without https:// and www. */
  function linkText(u) { return String(u).replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''); }
  function safeLink(u) { return /^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : ''; }

  function theme() {
    var b = document.getElementById('theme');
    if (b) b.addEventListener('click', function () {
      var h = document.documentElement, t = h.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      h.setAttribute('data-theme', t); try { localStorage.setItem('mbc-theme', t); } catch (e) {}
    });
  }

  /* A photo viewer for galleries: one photo large, with previous/next and swipe. */
  var viewer;
  function view(list, i, alt) {
    if (!viewer) {
      viewer = document.createElement('dialog');
      viewer.className = 'pv';
      viewer.setAttribute('aria-label', 'Photo');
      viewer.innerHTML = '<button class="ib pv-x" type="button" aria-label="Close">' + ic('close') + '</button>' +
        '<button class="ib pv-p" type="button" aria-label="Previous photo">' + ic('back') + '</button><figure></figure>' +
        '<button class="ib pv-n" type="button" aria-label="Next photo">' + ic('arrow') + '</button><span class="pv-c kick"></span>';
      document.body.appendChild(viewer);
      viewer.addEventListener('click', function (e) {
        if (e.target === viewer || e.target.closest('.pv-x')) viewer.close();
        else if (e.target.closest('.pv-p')) viewer.go(-1);
        else if (e.target.closest('.pv-n')) viewer.go(1);
      });
      viewer.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') viewer.go(-1); if (e.key === 'ArrowRight') viewer.go(1); });
      swipe(viewer, function (d) { viewer.go(d); });
    }
    viewer.go = function (d) {
      i = (i + d + list.length) % list.length;
      viewer.querySelector('figure').innerHTML = pic(list[i], 1600, alt);
      viewer.querySelector('.pv-c').textContent = (i + 1) + ' / ' + list.length;
      viewer.querySelector('.pv-p').hidden = viewer.querySelector('.pv-n').hidden = list.length < 2;
    };
    viewer.go(0);
    viewer.showModal();
  }
  function swipe(el, cb) {
    var x0 = null, y0 = 0;
    /* not when the swipe starts in something that scrolls sideways itself (a photo strip) */
    el.addEventListener('touchstart', function (e) { x0 = null; if (e.touches.length === 1 && !e.target.closest('.noswipe')) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) cb(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  /* One item at a time, with a list to jump between them (side list on wide screens, a strip
     of chips on phones), previous/next, arrow keys, swipe, and the address (#n) so a link can
     open a given item.
       o.items   the list; o.key(item) its number for the address
       o.nav     element for the list; o.navItem(item, i) its inner HTML
       o.detail  element for the item; o.render(item, i) its HTML
       o.name(item) short name for previous/next */
  function browse(o) {
    var cur = -1, items = o.items;
    function find() {
      var h = decodeURIComponent(location.hash.slice(1));
      for (var i = 0; i < items.length; i++) if (String(o.key(items[i])) === h) return i;
      if (o.alias) for (var j = 0; j < items.length; j++) if (String(o.alias(items[j])) === h) return j;   /* an older address */
      return 0;
    }
    o.nav.innerHTML = items.map(function (it, i) {
      return '<a href="#' + esc(o.key(it)) + '" data-i="' + i + '">' + o.navItem(it, i) + '</a>';
    }).join('');
    function show(i, fromUser) {
      if (i === cur || i < 0 || i >= items.length) return;
      cur = i;
      var it = items[i], prev = items[(i - 1 + items.length) % items.length], next = items[(i + 1) % items.length];
      o.detail.innerHTML = o.render(it, i) + (items.length > 1 ?
        '<nav class="pn" aria-label="Previous and next">' +
          '<a href="#' + esc(o.key(prev)) + '" data-go="-1"><small class="kick">' + ic('back') + ' Previous</small><b>' + esc(o.name(prev)) + '</b></a>' +
          '<a href="#' + esc(o.key(next)) + '" data-go="1"><small class="kick">Next ' + ic('arrow') + '</small><b>' + esc(o.name(next)) + '</b></a></nav>' : '');
      o.nav.querySelectorAll('a').forEach(function (a) {
        var on = +a.dataset.i === i;
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        if (on && fromUser !== 'nav') a.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      });
      if (history.replaceState) history.replaceState(null, '', '#' + o.key(it)); else location.hash = o.key(it);
      document.title = o.name(it) + ' · ' + o.title;
      if (fromUser) {
        var top = o.detail.getBoundingClientRect().top;
        if (top < 0 || top > innerHeight * .6) o.detail.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        var h = o.detail.querySelector('h2'); if (h) h.focus({ preventScroll: true });
      }
      if (o.after) o.after(it, i);
    }
    o.nav.addEventListener('click', function (e) { var a = e.target.closest('a[data-i]'); if (a) { e.preventDefault(); show(+a.dataset.i, 'nav'); } });
    o.detail.addEventListener('click', function (e) {
      var a = e.target.closest('a[data-go]'); if (a) { e.preventDefault(); show((cur + +a.dataset.go + items.length) % items.length, true); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test((e.target.tagName || '')) || document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowLeft') show((cur - 1 + items.length) % items.length, true);
      if (e.key === 'ArrowRight') show((cur + 1) % items.length, true);
    });
    swipe(o.detail, function (d) { show((cur + d + items.length) % items.length, true); });
    addEventListener('hashchange', function () { show(find(), true); });
    show(find(), false);
    return { show: show };
  }

  /* Cards in a grid, filter buttons above them, and the full details in a pop-up (with
     previous/next through the cards shown, arrow keys and swipe). Used by the Maker Awards and
     The Festival pages. The address (#key) opens a card, so it can be shared.
       o.items   the list;  o.key(item) its id for the address;  o.name(item) short name
       o.box     element for the cards;  o.card(item) the inner HTML of one card (a button)
       o.render(item) the pop-up's HTML (a .dt article's inside)
       o.filters element for the buttons; o.cats [{ name, label }]; o.catOf(item) its category name
                 (or o.match(item, name) when an item can be in more than one)
       o.title   page title (after the item's name while one is open)
       o.color(item) optional: the card's accent colour (CSS)
       o.after(item, dialog) after a pop-up is drawn (e.g. to wire photos) */
  function grid(o) {
    var cat = '', shown = o.items, dlg, cur = -1, base = document.title;
    function inCat(it, c) { return !c || (o.match ? o.match(it, c) : o.catOf(it) === c); }
    function count(c) { return o.items.filter(function (it) { return inCat(it, c); }).length; }
    if (o.filters && o.cats && o.cats.length) {
      o.filters.innerHTML = [{ name: '', label: 'All' }].concat(o.cats).map(function (c) {
        var n = count(c.name);
        return '<button type="button" data-cat="' + esc(c.name) + '" aria-pressed="' + (c.name === '' ? 'true' : 'false') + '"' + (n ? '' : ' disabled') + '>' + esc(c.label) + ' <span>' + n + '</span></button>';
      }).join('');
      o.filters.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-cat]'); if (!b || b.disabled) return;
        cat = b.dataset.cat;
        o.filters.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        draw();
      });
    }
    function draw() {
      shown = o.items.filter(function (it) { return inCat(it, cat); });
      o.box.innerHTML = shown.map(function (it, i) {
        return '<li><button type="button" class="cd" data-i="' + i + '" aria-haspopup="dialog"' + (o.color ? ' style="--c:' + o.color(it) + '"' : '') + '>' + o.card(it) + '</button></li>';
      }).join('');
    }
    function open(i) {
      if (!shown.length) return;
      cur = (i + shown.length) % shown.length;
      var it = shown[cur], prev = shown[(cur - 1 + shown.length) % shown.length], next = shown[(cur + 1) % shown.length];
      if (!dlg) {
        dlg = document.createElement('dialog'); dlg.className = 'dd';
        document.body.appendChild(dlg);
        dlg.addEventListener('click', function (e) {
          if (e.target === dlg || e.target.closest('.dd-x')) dlg.close();
          var a = e.target.closest('a[data-go]'); if (a) { e.preventDefault(); open(cur + +a.dataset.go); }
        });
        dlg.addEventListener('keydown', function (e) {
          if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '') || document.querySelector('dialog.pv[open]')) return;
          if (e.key === 'ArrowLeft') open(cur - 1); if (e.key === 'ArrowRight') open(cur + 1);
        });
        dlg.addEventListener('close', function () {
          if (history.replaceState) history.replaceState(null, '', location.pathname + location.search);
          document.title = base;
          var b = o.box.querySelector('[data-i="' + cur + '"]'); if (b) b.focus();
        });
        swipe(dlg, function (d) { if (!document.querySelector('dialog.pv[open]')) open(cur + d); });
      }
      dlg.setAttribute('aria-label', o.name(it));
      dlg.innerHTML = '<button class="ib dd-x" type="button" aria-label="Close">' + ic('close') + '</button>' +
        '<article class="dt"' + (o.color ? ' style="--c:' + o.color(it) + '"' : '') + '>' + o.render(it) + (shown.length > 1 ?
        '<nav class="pn" aria-label="Previous and next">' +
          '<a href="#' + esc(o.key(prev)) + '" data-go="-1"><small class="kick">' + ic('back') + ' Previous</small><b>' + esc(o.name(prev)) + '</b></a>' +
          '<a href="#' + esc(o.key(next)) + '" data-go="1"><small class="kick">Next ' + ic('arrow') + '</small><b>' + esc(o.name(next)) + '</b></a></nav>' : '') +
        '</article>';
      if (history.replaceState) history.replaceState(null, '', '#' + o.key(it));
      document.title = o.name(it) + ' · ' + o.title;
      if (!dlg.open) dlg.showModal();
      dlg.scrollTop = 0;
      var h = dlg.querySelector('h2'); if (h) h.focus({ preventScroll: true });
      if (o.after) o.after(it, dlg);
    }
    o.box.addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (b) open(+b.dataset.i); });
    draw();
    function fromHash() {
      var h = decodeURIComponent(location.hash.slice(1)); if (!h) return;
      for (var i = 0; i < shown.length; i++) if (String(o.key(shown[i])) === h) return open(i);
    }
    fromHash();
    addEventListener('hashchange', fromHash);
    return { open: open };
  }

  root.MBC_KIT = { ic: ic, esc: esc, paras: paras, pic: pic, picSrc: picSrc, initials: initials, linkText: linkText, safeLink: safeLink, theme: theme, view: view, browse: browse, grid: grid, ICON: ICON };
})(this);
