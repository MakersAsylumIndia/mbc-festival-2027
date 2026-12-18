/* Photos of people, cropped by the team to a square with the face in the middle
   (photos.html → team-photos.mjs). The site/face-crop.js window makes the square in the
   browser; it's kept here and served instead of the original wherever the website shows
   that person's photo (the "photo" of a host, co-host, speaker, line-up act or one of the
   People of the Festival).
   Blobs: crops → { list: { <attachment id>: { v, x, y, s, at, by } } }
          img/crop/<attachment id>-<v> → the square photo (WebP or JPEG)
   The website asks for /residency-photo/<attachment id>-c<v>: a new crop gets a new address,
   so browsers and Netlify's image service never show an old one. */
import { getJSON, setJSON, getBytes, setBytes, remove, takeLock, dropLock } from './store.mjs';

var KEY = 'crops', seen = null, seenAt = 0;
export var CROP_MAX = 1024 * 1024;

export async function cropList(fresh) {
  if (!fresh && seen && Date.now() - seenAt < 60e3) return seen;
  var c = await getJSON(KEY);
  seen = (c && c.list) || {}; seenAt = Date.now();
  return seen;
}
export function forgetCrops() { seen = null; seenAt = 0; }

var PHOTO = /^\/residency-photo\/(att[A-Za-z0-9]{14})$/;
/* every "photo" in what a function sends, pointed at its crop when there is one (a copy) */
export async function withCrops(data) {
  var list;
  try { list = await cropList(); } catch (e) { console.error('Crops not read: ' + e.message); return data; }
  if (!Object.keys(list).length) return data;
  data = JSON.parse(JSON.stringify(data));   /* a copy: the cached lists stay as they are */
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    Object.keys(o).forEach(function (k) {
      var v = o[k], m = k === 'photo' && typeof v === 'string' && PHOTO.exec(v);
      if (m && list[m[1]]) o[k] = v + '-c' + list[m[1]].v;
      else if (v && typeof v === 'object') walk(v);
    });
  })(data);
  return data;
}

/* the address part after /residency-photo/: "attXXXX" or "attXXXX-c3" */
export function parsePhotoId(s) {
  var m = /^(att[A-Za-z0-9]{14})(?:-c(\d{1,6}))?$/.exec(String(s || ''));
  return m ? { id: m[1], v: m[2] ? +m[2] : 0 } : null;
}
export async function cropBytes(id, v) { return getBytes('img/crop/' + id + '-' + v); }

/* only WebP or JPEG, square, within 1 MB */
export function cropType(b) {
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  return null;
}
function num(x, lo, hi) { x = +x; return isFinite(x) && x >= lo && x <= hi ? Math.round(x * 10000) / 10000 : null; }
export function cleanCrop(c) {
  var x = num(c && c.x, 0, 1), y = num(c && c.y, 0, 1), s = num(c && c.s, 0.01, 1);
  return x == null || y == null || s == null ? null : { x: x, y: y, s: s };
}

async function change(fn) {
  var l = null;
  for (var i = 0; i < 6 && !l; i++) { l = await takeLock('lock/crops', 15e3, 300); if (!l) await new Promise(function (ok) { setTimeout(ok, 400); }); }
  if (!l) throw new Error('busy');
  try {
    var c = (await getJSON(KEY)) || { list: {} };
    var r = await fn(c.list);
    c.at = Date.now();
    await setJSON(KEY, c);
    seen = c.list; seenAt = Date.now();
    return r;
  } finally { await dropLock(l); }
}
export async function saveCrop(id, bytes, crop, by) {
  return change(async function (list) {
    var old = list[id], v = (old ? old.v : 0) + 1;
    await setBytes('img/crop/' + id + '-' + v, bytes);
    list[id] = { v: v, x: crop.x, y: crop.y, s: crop.s, at: new Date().toISOString(), by: by };
    if (old) await remove('img/crop/' + id + '-' + old.v).catch(function () {});
    return list[id];
  });
}
export async function dropCrop(id) {
  return change(async function (list) {
    var old = list[id]; if (!old) return null;
    delete list[id];
    await remove('img/crop/' + id + '-' + old.v).catch(function () {});
    return old;
  });
}
