/* Crop a person's photo to a square with their face in the middle, so every face on the
   website sits in the same place in its circle or card.
   Used by the forms (host, co-host and speaker photos: form-kit.js) and the team's Photos
   page (photos.html). The face is found in the browser (vendor/face/: TensorFlow.js and the
   BlazeFace model, loaded only when needed); the photo never goes anywhere else for it.

   MBC_FACECROP(src, opts) → Promise<{ blob, crop } | null>
     Opens the crop window. src: a File / Blob, or the address of a photo on this site.
     opts: { crop: { x, y, s } to start from (skips finding the face), title, size (800) }
     The circle starts on the face (or the middle when none is found); people drag and zoom,
     then USE THIS gives a square WebP (JPEG where the browser can't make WebP), at most
     `size` pixels across. CANCEL gives null. Rejects with a message people can read when
     the photo can't be opened.
   MBC_FACECROP.find(src) → Promise<{ crop, face }>: the starting crop, without the window.
   MBC_FACECROP.make(src, crop, size) → Promise<Blob>: the square photo for a crop.
   A crop is { x, y, s }: the middle of the square as a share of the photo's width and
   height, and its side as a share of the photo's shorter side. */
(function () {
  var BASE = '/vendor/face/', SIZE = 800, MIN_SIDE = 160;
  var FILES = ['tf-core.min.js', 'tf-backend-cpu.min.js', 'tf-converter.min.js', 'blazeface.min.js'];

  /* ---------- opening the photo ---------- */
  function viaImg(blob) {
    return new Promise(function (ok, no) {
      var u = URL.createObjectURL(blob), im = new Image();
      im.onload = function () { ok({ img: im, w: im.naturalWidth, h: im.naturalHeight }); };
      im.onerror = function () { URL.revokeObjectURL(u); no(new Error('decode')); };
      im.src = u;
    });
  }
  function open(src) {
    var get = typeof src === 'string'
      ? fetch(src, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('That photo couldn’t be loaded. Try again.'); return r.blob(); })
      : Promise.resolve(src);
    return get.then(function (blob) {
      if (!blob || blob.size > 40 * 1024 * 1024) throw new Error('Over 40 MB. Pick a smaller photo.');
      if (window.createImageBitmap) {
        return createImageBitmap(blob, { imageOrientation: 'from-image' })
          .then(function (b) { return { img: b, w: b.width, h: b.height }; }, function () { return viaImg(blob); });
      }
      return viaImg(blob);
    }).then(function (p) {
      if (!p.w || !p.h) throw new Error('decode');
      return p;
    }).catch(function (e) {
      if (e && e.message && e.message !== 'decode') throw e;
      throw new Error('This photo’s format can’t be opened here. Save or export it as a JPG or PNG, then add it again.');
    });
  }

  /* ---------- finding the face ---------- */
  var model = null;
  function script(name) {
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = BASE + name; s.async = false;
      s.onload = ok; s.onerror = function () { no(new Error('load')); };
      document.head.appendChild(s);
    });
  }
  function loadModel() {
    if (model) return model;
    /* one after another: each needs the one before it */
    model = (window.blazeface ? Promise.resolve() : FILES.reduce(function (p, f) { return p.then(function () { return script(f); }); }, Promise.resolve()))
      .then(function () { return window.tf.setBackend('cpu'); })
      .then(function () { return window.blazeface.load({ modelUrl: BASE + 'model.json', maxFaces: 4 }); });
    model.catch(function () { model = null; });
    return model;
  }
  /* the clearest, biggest face: { cx, cy, fw } as shares of the photo, or null */
  function findFace(p) {
    var k = Math.min(1, 640 / Math.max(p.w, p.h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(p.w * k)); c.height = Math.max(1, Math.round(p.h * k));
    c.getContext('2d').drawImage(p.img, 0, 0, c.width, c.height);
    var timer, late = new Promise(function (ok) { timer = setTimeout(function () { ok(null); }, 20000); });
    var work = loadModel().then(function (m) { return m.estimateFaces(c, false); }).then(function (list) {
      var best = null;
      (list || []).forEach(function (f) {
        var a = f.topLeft, b = f.bottomRight, prob = +(f.probability && f.probability[0] != null ? f.probability[0] : f.probability);
        if (!(prob >= 0.75)) return;
        var fw = (b[0] - a[0]) / c.width, score = prob * fw;
        if (!best || score > best.score) best = { cx: (a[0] + b[0]) / 2 / c.width, cy: (a[1] + b[1]) / 2 / c.height, fw: fw, score: score };
      });
      return best;
    }, function () { return null; });
    return Promise.race([work, late]).then(function (f) { clearTimeout(timer); return f; });
  }
  /* head and shoulders: the square is about 2.4 faces wide, the face a little above the middle */
  function cropFor(face, w, h) {
    var m = Math.min(w, h);
    if (!face) return fit({ x: 0.5, y: h > w * 1.1 ? 0.4 : 0.5, s: 1 }, w, h);
    var side = Math.min(m, Math.max(face.fw * w * 2.4, Math.min(m, 480)));
    return fit({ x: face.cx, y: (face.cy * h + side * 0.06) / h, s: side / m }, w, h);
  }
  /* keep the square inside the photo */
  function fit(c, w, h) {
    var m = Math.min(w, h), minS = Math.min(1, MIN_SIDE / m), s = Math.max(minS, Math.min(1, +c.s || 1)), side = s * m;
    var x = Math.max(side / 2, Math.min(w - side / 2, (+c.x || 0.5) * w)), y = Math.max(side / 2, Math.min(h - side / 2, (+c.y || 0.5) * h));
    return { x: x / w, y: y / h, s: s };
  }
  function draw(p, crop, canvas, out) {
    var m = Math.min(p.w, p.h), side = crop.s * m, ctx = canvas.getContext('2d');
    canvas.width = canvas.height = out;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out, out);
    ctx.drawImage(p.img, crop.x * p.w - side / 2, crop.y * p.h - side / 2, side, side, 0, 0, out, out);
  }
  function toBlob(c, type, q) { return new Promise(function (ok) { c.toBlob(ok, type, q); }); }
  function render(p, crop, size) {
    var c = document.createElement('canvas'), side = crop.s * Math.min(p.w, p.h);
    draw(p, crop, c, Math.max(1, Math.round(Math.min(size || SIZE, side))));
    return toBlob(c, 'image/webp', 0.86).then(function (b) { return b && b.type === 'image/webp' ? b : toBlob(c, 'image/jpeg', 0.86); })
      .then(function (b) { if (!b) throw new Error('We couldn’t process that photo.'); return b; });
  }

  /* ---------- the crop window ---------- */
  var CSS = '.fc-back{position:fixed;inset:0;z-index:9999;background:rgba(13,13,18,.72);display:flex;align-items:center;justify-content:center;padding:16px}' +
    '.fc-box{background:var(--card,#FAFAF6);color:var(--ink,#0D0D12);border:2px solid var(--line,#1A1A20);box-shadow:6px 6px 0 #0D0D12;width:min(100%,440px);max-height:100%;overflow:auto;padding:18px}' +
    '.fc-box h2{font:800 18px/1.2 Unbounded,sans-serif;margin:0 0 4px}' +
    '.fc-sub{margin:0 0 12px;font:400 13px/1.45 Inter,system-ui,sans-serif;color:var(--ink2,#50505C)}' +
    '.fc-stage{position:relative;width:100%;aspect-ratio:1;overflow:hidden;background:#0D0D12;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}' +
    '.fc-stage:active{cursor:grabbing}.fc-stage:focus-visible{outline:3px solid var(--y,#FFD60A);outline-offset:2px}' +
    '.fc-stage canvas{display:block;width:100%;height:100%}' +
    '.fc-ring{position:absolute;inset:0;border-radius:50%;box-shadow:0 0 0 9999px rgba(13,13,18,.55);border:2px solid rgba(255,255,255,.9);pointer-events:none}' +
    '.fc-zoom{display:flex;align-items:center;gap:10px;margin:12px 0 0;font:700 16px/1 "JetBrains Mono",monospace}' +
    '.fc-zoom input{flex:1;accent-color:#0D0D12}[data-theme=dark] .fc-zoom input{accent-color:var(--y,#FFD60A)}' +
    '.fc-note{margin:10px 0 0;min-height:1.45em;font:400 12px/1.45 "JetBrains Mono",monospace;color:var(--ink2,#50505C)}' +
    '.fc-acts{display:flex;gap:10px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap}' +
    '.fc-acts button{padding:12px 16px;font:700 12.5px/1 "JetBrains Mono",monospace;letter-spacing:.04em;border:2px solid var(--line,#1A1A20);background:var(--card,#FAFAF6);color:var(--ink,#0D0D12);box-shadow:3px 3px 0 var(--sh,#1A1A20);cursor:pointer;border-radius:0}' +
    '.fc-acts .y{background:var(--y,#FFD60A);color:#0D0D12;border-color:#0D0D12;box-shadow:3px 3px 0 #0D0D12}' +
    '.fc-acts button:disabled{opacity:.5;cursor:default}';
  function styleOnce() {
    if (document.getElementById('fc-css')) return;
    var s = document.createElement('style'); s.id = 'fc-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  function windowFor(p, opts, found) {
    styleOnce();
    return new Promise(function (done) {
      var back = document.createElement('div'), before = document.activeElement;
      back.className = 'fc-back';
      back.innerHTML = '<div class="fc-box" role="dialog" aria-modal="true" aria-labelledby="fcT" aria-describedby="fcS">' +
        '<h2 id="fcT"></h2><p class="fc-sub" id="fcS">The circle is how the photo shows on the website. Drag the photo to move it, and zoom with the slider.</p>' +
        '<div class="fc-stage" tabindex="0" aria-label="Photo: drag, or use the arrow keys, to move it; plus and minus to zoom"><canvas></canvas><div class="fc-ring"></div></div>' +
        '<label class="fc-zoom"><span aria-hidden="true">−</span><input type="range" min="0" max="1000" step="1" aria-label="Zoom"><span aria-hidden="true">+</span></label>' +
        '<p class="fc-note" aria-live="polite"></p>' +
        '<div class="fc-acts"><button type="button" data-fc="no">CANCEL</button><button type="button" class="y" data-fc="ok">USE THIS</button></div></div>';
      back.querySelector('h2').textContent = opts.title || 'Fit the face in the circle';
      document.body.appendChild(back);
      var stage = back.querySelector('.fc-stage'), canvas = stage.querySelector('canvas'), zoom = back.querySelector('input'), note = back.querySelector('.fc-note');
      var m = Math.min(p.w, p.h), minS = Math.min(1, MIN_SIDE / m), crop = fit(opts.crop || cropFor(null, p.w, p.h), p.w, p.h), touched = !!opts.crop, frame = 0;
      var oldOverflow = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
      function paint() {
        frame = 0;
        var px = Math.round(stage.clientWidth * (window.devicePixelRatio || 1)) || 400;
        draw(p, crop, canvas, Math.min(px, 1200));
      }
      function later() { if (!frame) frame = requestAnimationFrame(paint); }
      function toSlider() { zoom.value = minS >= 1 ? 0 : Math.round(1000 * Math.log(crop.s) / Math.log(minS)); zoom.disabled = minS >= 1; }
      function set(c) { crop = fit(c, p.w, p.h); later(); }
      function zoomTo(s) { set({ x: crop.x, y: crop.y, s: s }); toSlider(); touched = true; }
      toSlider(); paint();
      note.textContent = opts.crop ? 'Adjust if you need to, then press USE THIS.' : 'Finding the face…';
      if (!opts.crop) {
        found.then(function (f) {
          if (!back.parentNode) return;
          if (!touched) { crop = cropFor(f, p.w, p.h); toSlider(); later(); }
          note.textContent = f ? 'Face found. Adjust if you need to, then press USE THIS.' : 'Move and zoom so the face sits in the circle, then press USE THIS.';
        });
      }
      /* drag with a finger or the mouse; two fingers pinch to zoom */
      var pts = {}, pinch = 0;
      function scale() { return crop.s * m / stage.clientWidth; }
      stage.addEventListener('pointerdown', function (e) { stage.setPointerCapture(e.pointerId); pts[e.pointerId] = { x: e.clientX, y: e.clientY }; pinch = 0; touched = true; });
      stage.addEventListener('pointermove', function (e) {
        var o = pts[e.pointerId]; if (!o) return;
        var ids = Object.keys(pts);
        if (ids.length === 2) {
          pts[e.pointerId] = { x: e.clientX, y: e.clientY };
          var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinch) zoomTo(crop.s * pinch / Math.max(1, d));
          pinch = d; return;
        }
        var k = scale();
        set({ x: crop.x - (e.clientX - o.x) * k / p.w, y: crop.y - (e.clientY - o.y) * k / p.h, s: crop.s });
        pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      });
      function up(e) { delete pts[e.pointerId]; pinch = 0; }
      stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
      stage.addEventListener('wheel', function (e) { e.preventDefault(); zoomTo(crop.s * (e.deltaY > 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
      zoom.addEventListener('input', function () { zoomTo(Math.pow(minS, zoom.value / 1000)); });
      stage.addEventListener('keydown', function (e) {
        var step = crop.s * m * 0.04, dx = 0, dy = 0;
        if (e.key === 'ArrowLeft') dx = -step; else if (e.key === 'ArrowRight') dx = step; else if (e.key === 'ArrowUp') dy = -step; else if (e.key === 'ArrowDown') dy = step;
        else if (e.key === '+' || e.key === '=') { e.preventDefault(); return zoomTo(crop.s / 1.08); }
        else if (e.key === '-' || e.key === '_') { e.preventDefault(); return zoomTo(crop.s * 1.08); }
        else return;
        e.preventDefault(); touched = true; set({ x: crop.x + dx / p.w, y: crop.y + dy / p.h, s: crop.s });
      });
      window.addEventListener('resize', later);
      function close(v) {
        window.removeEventListener('resize', later); document.removeEventListener('keydown', esc, true);
        document.documentElement.style.overflow = oldOverflow;
        if (back.parentNode) back.parentNode.removeChild(back);
        if (before && before.focus) try { before.focus(); } catch (e) {}
        done(v);
      }
      function esc(e) { if (e.key === 'Escape') { e.preventDefault(); close(null); } else if (e.key === 'Tab') { var f = [].slice.call(back.querySelectorAll('[tabindex="0"],input,button')).filter(function (x) { return !x.disabled; }), i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } } }
      document.addEventListener('keydown', esc, true);
      back.addEventListener('click', function (e) {
        var b = e.target.closest('[data-fc]'); if (!b) return;
        if (b.dataset.fc === 'no') return close(null);
        b.disabled = true; note.textContent = 'Saving the crop…';
        var c = { x: crop.x, y: crop.y, s: crop.s };
        render(p, c, opts.size).then(function (blob) { close({ blob: blob, crop: c }); }, function (er) { b.disabled = false; note.textContent = er.message; });
      });
      back.querySelector('[data-fc=ok]').focus();
    });
  }

  window.MBC_FACECROP = function (src, opts) {
    opts = opts || {};
    return open(src).then(function (p) {
      var found = opts.crop ? Promise.resolve(null) : findFace(p);
      return windowFor(p, opts, found);
    });
  };
  window.MBC_FACECROP.find = function (src) {
    return open(src).then(function (p) { return findFace(p).then(function (f) { return { crop: cropFor(f, p.w, p.h), face: f }; }); });
  };
  window.MBC_FACECROP.make = function (src, crop, size) {
    return open(src).then(function (p) { return render(p, fit(crop, p.w, p.h), size); });
  };
  /* start loading the face finder early (e.g. when a photo button is first touched) */
  window.MBC_FACECROP.warm = function () { loadModel().catch(function () {}); };
})();
