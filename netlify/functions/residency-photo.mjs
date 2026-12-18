/* A residency photo for the website: GET /residency-photo/<Airtable attachment id>
   Only photos of rows in "Live residencies" (or their linked application and studio) and of
   Live speakers, Maker Awards nominations shown on the website and the Live Festival line-up
   are served, and the photos of People of the Festival and the partner logos shown on the home page.
   The first request copies the photo from Airtable into Blobs (img/<id>); after that it's
   served from there, so it keeps working when Airtable's own link expires. Pages ask for it
   through Netlify's image service (/.netlify/images?...&fm=webp), which shrinks it and turns
   it into WebP; the plain address is the fallback.
   /residency-photo/<id>-c<n> is a person's photo as the team cropped it (lib/crops.mjs); if
   that crop has since been taken away, the original is served instead.
   A short video clip (MP4, MOV or WebM, up to 25 MB) is copied and served the same way, in
   parts when the browser asks for a range (phones need that to play and skip through it). */
import { getBytes, setBytes } from '../lib/store.mjs';
import { residencies } from '../lib/catalog.mjs';
import { speakers } from '../lib/speakers.mjs';
import { people } from '../lib/people.mjs';
import { partners } from '../lib/partners.mjs';
import { nominees, lineup } from '../lib/showcase.mjs';
import { parsePhotoId, cropBytes, cropType } from '../lib/crops.mjs';

export const config = { path: '/residency-photo/:id' };

var MAX = 5 * 1024 * 1024, VMAX = 25 * 1024 * 1024, PART = 2 * 1024 * 1024;
/* a video clip: MP4 / MOV ("ftyp" box, not a photo's HEIC/AVIF) or WebM */
function sniffVideo(b) {
  if (b.length > 12 && String.fromCharCode(b[4], b[5], b[6], b[7]) === 'ftyp') {
    var brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (/^(avif|avis|heic|heix|hevc|heim|heis|mif1|msf1)$/.test(brand)) return null;
    return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  }
  if (b.length > 4 && b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'video/webm';
  return null;
}
function sniff(b) {
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b.length > 12 && String.fromCharCode(b[4], b[5], b[6], b[7]) === 'ftyp' && /avif|avis/.test(String.fromCharCode(b[8], b[9], b[10], b[11]))) return 'image/avif';
  return null;
}
function fromAirtable(u) {
  try { var h = new URL(u).hostname; return /(^|\.)airtableusercontent\.com$/.test(h) || h === 'dl.airtable.com'; } catch (e) { return false; }
}
function notFound() { return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } }); }

export default async function (req, context) {
  var want = parsePhotoId((context && context.params && context.params.id) || new URL(req.url).pathname.split('/').pop());
  if (!want) return notFound();
  var id = want.id;
  if (want.v) {
    var cb = await cropBytes(id, want.v), ct = cb && cropType(new Uint8Array(cb));
    if (ct) return new Response(new Uint8Array(cb), { status: 200, headers: { 'Content-Type': ct, 'Cache-Control': 'public, max-age=604800, immutable' } });
  }
  var bytes = await getBytes('img/' + id);
  if (!bytes) {
    /* which copy knows this photo: the residencies', the speakers', the nominees', the line-up's, the people's or the partners' */
    var from, c, p, copies = [residencies, speakers, nominees, lineup, people, partners];
    for (var k = 0; k < copies.length && !p; k++) { from = copies[k]; c = await from(10 * 60e3); p = c && c.photos && c.photos[id]; }
    if (!p) return notFound();
    /* Airtable's links last a couple of hours: get fresh ones if the copy is older than an hour */
    if (Date.now() - c.at > 60 * 60e3) { c = await from(0); p = c && c.photos && c.photos[id]; if (!p) return notFound(); }
    if (/^video\//.test(p.type || '') && p.size > VMAX) return new Response('Video too big to show', { status: 404, headers: { 'Cache-Control': 'public, max-age=600' } });
    var src = p.size > 3 * 1024 * 1024 && p.large ? p.large : p.url;
    if (!fromAirtable(src)) return notFound();
    var r = await fetch(src);
    if (!r.ok) return new Response('Photo not available right now', { status: 502, headers: { 'Cache-Control': 'no-store' } });
    var buf = new Uint8Array(await r.arrayBuffer()), isVid = !sniff(buf) && !!sniffVideo(buf);
    if (buf.length > (isVid ? VMAX : MAX) || !(sniff(buf) || isVid)) return new Response('Photo not available', { status: 502, headers: { 'Cache-Control': 'no-store' } });
    await setBytes('img/' + id, buf);
    bytes = buf;
  }
  var b = new Uint8Array(bytes), type = sniff(b);
  if (type) return new Response(b, { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=604800, immutable' } });
  type = sniffVideo(b);
  if (!type) return notFound();
  /* a video: the part asked for (at most 2 MB at a time), or the whole clip when it's small.
     Netlify's edge cache is kept out of it, so one range can't be served for another. */
  var head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400', 'Netlify-CDN-Cache-Control': 'no-store' };
  var m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || ''), n = b.length;
  if (!m && n <= PART) return new Response(b, { status: 200, headers: Object.assign({ 'Content-Length': String(n) }, head) });
  var from = m && m[1] !== '' ? +m[1] : m && m[2] !== '' ? Math.max(0, n - +m[2]) : 0;
  var to = m && m[1] !== '' && m[2] !== '' ? Math.min(+m[2], n - 1) : n - 1;
  if (from >= n || to < from) return new Response(null, { status: 416, headers: Object.assign({ 'Content-Range': 'bytes */' + n }, head) });
  to = Math.min(to, from + PART - 1);
  return new Response(b.slice(from, to + 1), { status: 206, headers: Object.assign({ 'Content-Range': 'bytes ' + from + '-' + to + '/' + n, 'Content-Length': String(to - from + 1) }, head) });
}
