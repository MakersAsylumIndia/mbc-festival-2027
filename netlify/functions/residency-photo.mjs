/* A residency photo for the website: GET /residency-photo/<Airtable attachment id>
   Only photos of rows in "Live residencies" (or their linked application and studio) and of
   Live speakers, Maker Awards nominations shown on the website and the Live Festival line-up
   are served, and the photos of People of the Festival shown on the home page.
   The first request copies the photo from Airtable into Blobs (img/<id>); after that it's
   served from there, so it keeps working when Airtable's own link expires. Pages ask for it
   through Netlify's image service (/.netlify/images?...&fm=webp), which shrinks it and turns
   it into WebP; the plain address is the fallback. */
import { getBytes, setBytes } from '../lib/store.mjs';
import { residencies } from '../lib/catalog.mjs';
import { speakers } from '../lib/speakers.mjs';
import { people } from '../lib/people.mjs';
import { nominees, lineup } from '../lib/showcase.mjs';

export const config = { path: '/residency-photo/:id' };

var MAX = 5 * 1024 * 1024;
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
  var id = (context && context.params && context.params.id) || new URL(req.url).pathname.split('/').pop();
  if (!/^att[A-Za-z0-9]{14}$/.test(id)) return notFound();
  var bytes = await getBytes('img/' + id);
  if (!bytes) {
    /* which copy knows this photo: the residencies', the speakers', the nominees' or the line-up's */
    var from, c, p, copies = [residencies, speakers, nominees, lineup, people];
    for (var k = 0; k < copies.length && !p; k++) { from = copies[k]; c = await from(10 * 60e3); p = c && c.photos && c.photos[id]; }
    if (!p) return notFound();
    /* Airtable's links last a couple of hours: get fresh ones if the copy is older than an hour */
    if (Date.now() - c.at > 60 * 60e3) { c = await from(0); p = c && c.photos && c.photos[id]; if (!p) return notFound(); }
    var src = p.size > 3 * 1024 * 1024 && p.large ? p.large : p.url;
    if (!fromAirtable(src)) return notFound();
    var r = await fetch(src);
    if (!r.ok) return new Response('Photo not available right now', { status: 502, headers: { 'Cache-Control': 'no-store' } });
    var buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > MAX || !sniff(buf)) return new Response('Photo not available', { status: 502, headers: { 'Cache-Control': 'no-store' } });
    await setBytes('img/' + id, buf);
    bytes = buf;
  }
  var b = new Uint8Array(bytes), type = sniff(b);
  if (!type) return notFound();
  return new Response(b, { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=604800, immutable' } });
}
