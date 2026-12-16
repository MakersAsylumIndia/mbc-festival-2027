/* Balancing partner logos, so a row of very different logos looks even on the home page.
   The page shows every logo image at the same height, so the empty space around a logo decides
   how big it looks. For each partner this:
     1. finds the logo itself: the pixels that aren't see-through (or, on a solid background,
        that differ from the corner colour), and the tightest box around them;
     2. measures its shape (width ÷ height) and how much of that box is ink;
     3. picks a size so every logo carries about the same weight: long logos come out shorter,
        compact ones taller, heavy solid ones a little smaller and thin airy ones a little larger,
        never taller than FMAX of the canvas;
     4. draws it centred on a transparent canvas H pixels tall and at least MIN_RATIO times as
        wide (so the page never treats it as a square logo and draws it taller).
   The light and dark versions get the same size and place, measured from the light one.
   Logos already balanced come out the same: the old padding is trimmed off and added back.
   Reads PNG and JPEG; anything else (or a file that can't be read) returns null, and the
   original logo is shown instead. Change VERSION when changing the numbers below, so every
   logo is balanced again. */
import pngjs from 'pngjs';
import jpeg from 'jpeg-js';
var PNG = pngjs.PNG;

export var VERSION = 'b1';
var H = 240, T = 0.9, FMAX = 0.86, MIN_RATIO = 1.45, SIDE = 0.04, BG_MARGIN = 0.1;
var MAX_PIXELS = 25e6;

/* bytes → { w, h, d: RGBA bytes }, or null */
export function decode(bytes) {
  var b = bytes instanceof Uint8Array ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length) : Buffer.from(bytes);
  try {
    if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) {
      var p = PNG.sync.read(b);
      return p.width * p.height > MAX_PIXELS ? null : { w: p.width, h: p.height, d: p.data };
    }
    if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) {
      var j = jpeg.decode(b, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 512 });
      return { w: j.width, h: j.height, d: j.data };
    }
  } catch (e) { return null; }
  return null;
}

/* where the ink is: { opaque, x0, y0, x1, y1, density }, or null when there's none */
export function measure(img) {
  var w = img.w, h = img.h, d = img.d, opaque = true, i;
  for (i = 3; i < d.length; i += 4) if (d[i] < 250) { opaque = false; break; }
  var br = d[0], bg = d[1], bb = d[2], x0 = w, y0 = h, x1 = -1, y1 = -1, ink = 0;
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    i = (y * w + x) * 4;
    var on = opaque ? Math.max(Math.abs(d[i] - br), Math.abs(d[i + 1] - bg), Math.abs(d[i + 2] - bb)) > 48 : d[i + 3] > 24;
    if (on) { ink++; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  }
  /* a solid block with no background around it (like an app icon): the whole picture is the logo */
  if (x1 < 0 && opaque) return { opaque: false, x0: 0, y0: 0, x1: w - 1, y1: h - 1, density: 1 };
  if (x1 < 0) return null;
  return { opaque: opaque, x0: x0, y0: y0, x1: x1, y1: y1, density: ink / ((x1 - x0 + 1) * (y1 - y0 + 1)) };
}

/* how big the logo is drawn: { hc, wc, W } (logo height and width, canvas width) */
export function size(m) {
  var cw = m.x1 - m.x0 + 1, ch = m.y1 - m.y0 + 1, aspect = cw / ch;
  var heavy = Math.min(1.4, Math.max(0.7, Math.sqrt(m.density / 0.3)));
  var f = Math.min(FMAX, Math.sqrt(T / (aspect * heavy)));
  var hc = Math.max(1, Math.round(H * f)), wc = Math.max(1, Math.round(hc * aspect));
  return { hc: hc, wc: wc, W: Math.max(wc + Math.round(2 * SIDE * H), Math.ceil(MIN_RATIO * H)) };
}

/* the part (sx, sy, sw, sh) of img, drawn at (dx, dy, dw, dh) on out: averaged when shrinking,
   blended between neighbours when enlarging, with see-through edges kept clean */
function draw(img, sx, sy, sw, sh, out, W, dx, dy, dw, dh) {
  var d = img.d, iw = img.w, ih = img.h, kx = sw / dw, ky = sh / dh;
  function px(x, y, acc, wt) {
    x = Math.min(iw - 1, Math.max(0, x)); y = Math.min(ih - 1, Math.max(0, y));
    var i = (y * iw + x) * 4, a = d[i + 3] / 255 * wt;
    acc[0] += d[i] * a; acc[1] += d[i + 1] * a; acc[2] += d[i + 2] * a; acc[3] += a; acc[4] += wt;
  }
  for (var oy = 0; oy < dh; oy++) for (var ox = 0; ox < dw; ox++) {
    var acc = [0, 0, 0, 0, 0];
    if (kx > 1 || ky > 1) {           /* shrinking: average every source pixel the output pixel covers */
      var fx0 = sx + ox * kx, fx1 = fx0 + kx, fy0 = sy + oy * ky, fy1 = fy0 + ky;
      for (var y = Math.floor(fy0); y < Math.ceil(fy1); y++) {
        var wy = Math.min(fy1, y + 1) - Math.max(fy0, y);
        for (var x = Math.floor(fx0); x < Math.ceil(fx1); x++) px(x, y, acc, wy * (Math.min(fx1, x + 1) - Math.max(fx0, x)));
      }
    } else {                          /* enlarging: blend the four nearest source pixels */
      var gx = sx + (ox + 0.5) * kx - 0.5, gy = sy + (oy + 0.5) * ky - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), tx = gx - ix, ty = gy - iy;
      px(ix, iy, acc, (1 - tx) * (1 - ty)); px(ix + 1, iy, acc, tx * (1 - ty)); px(ix, iy + 1, acc, (1 - tx) * ty); px(ix + 1, iy + 1, acc, tx * ty);
    }
    var o = ((dy + oy) * W + dx + ox) * 4;
    if (acc[3] > 0) { out[o] = Math.round(acc[0] / acc[3]); out[o + 1] = Math.round(acc[1] / acc[3]); out[o + 2] = Math.round(acc[2] / acc[3]); }
    out[o + 3] = Math.round(255 * acc[3] / acc[4]);
  }
}

function render(img, m, s) {
  /* same height as the light logo; width from this logo's own shape, so a dark version that's
     cut a little differently isn't stretched */
  var sx = m.x0, sy = m.y0, sw = m.x1 - m.x0 + 1, sh = m.y1 - m.y0 + 1, dh = s.hc, dw = Math.max(1, Math.round(s.hc * sw / sh));
  if (m.opaque) {   /* a logo on its own solid background: keep a little of that background around it */
    var pad = Math.round(BG_MARGIN * sh), k = s.hc / sh;
    sx = Math.max(0, m.x0 - pad); sy = Math.max(0, m.y0 - pad);
    sw = Math.min(img.w, m.x1 + 1 + pad) - sx; sh = Math.min(img.h, m.y1 + 1 + pad) - sy;
    dw = Math.round(sw * k); dh = Math.round(sh * k);
  }
  dh = Math.min(dh, H); var W = Math.max(s.W, dw + Math.round(2 * SIDE * H));
  var out = Buffer.alloc(W * H * 4);
  draw(img, sx, sy, sw, sh, out, W, Math.floor((W - dw) / 2), Math.floor((H - dh) / 2), dw, dh);
  var p = new PNG({ width: W, height: H }); p.data = out;
  return new Uint8Array(PNG.sync.write(p, { colorType: 6 }));
}

/* the balanced light and dark logos (PNG bytes) for one partner, or null if they can't be made.
   dark is optional; when given, it's drawn the same size as the light one. */
export function balance(lightBytes, darkBytes) {
  var li = decode(lightBytes), lm = li && measure(li);
  if (!lm) return null;
  var s = size(lm), out = { light: render(li, lm, s) };
  if (darkBytes) {
    var di = decode(darkBytes), dm = di && measure(di);
    if (!dm) return null;
    out.dark = render(di, dm, s);
  }
  return out;
}
