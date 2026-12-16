/* A partner logo for the home page, balanced so the row looks even:
   GET /partner-logo/<version>.<light logo id>.<dark logo id>.<l or d>
   Only logos of partners shown on the website (lib/partners.mjs) are served. The first request
   copies the partner's original logo(s) from Airtable into Blobs (img/<id>, shared with
   residency-photo.mjs), balances the light and dark versions together (lib/logo-balance.mjs)
   and keeps both (logo/<version>.<light>.<dark>.<l|d>); after that they're served from there.
   A logo that can't be balanced (not PNG or JPEG, or unreadable) is sent on to its original. */
import { getBytes, setBytes } from '../lib/store.mjs';
import { partners } from '../lib/partners.mjs';
import { balance, VERSION } from '../lib/logo-balance.mjs';

export const config = { path: '/partner-logo/:id' };

var MAX = 5 * 1024 * 1024;
function notFound() { return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } }); }
function png(b) { return new Response(b, { status: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800, immutable' } }); }
function fromAirtable(u) {
  try { var h = new URL(u).hostname; return /(^|\.)airtableusercontent\.com$/.test(h) || h === 'dl.airtable.com'; } catch (e) { return false; }
}

/* the original logo's bytes: from Blobs, or copied from Airtable now. null if it can't be had. */
async function original(id, c, refresh) {
  var b = await getBytes('img/' + id);
  if (b) return new Uint8Array(b);
  /* Airtable's links last a couple of hours: get fresh ones if the copy is older than an hour */
  if (Date.now() - c.at > 60 * 60e3) c = (await refresh()) || c;
  var p = c.photos && c.photos[id];
  if (!p) return null;
  var src = p.size > 3 * 1024 * 1024 && p.large ? p.large : p.url;
  if (!fromAirtable(src)) return null;
  var r = await fetch(src);
  if (!r.ok) return null;
  var buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > MAX) return null;
  await setBytes('img/' + id, buf);
  return buf;
}

export default async function (req, context) {
  var id = (context && context.params && context.params.id) || new URL(req.url).pathname.split('/').pop();
  var m = /^(b\d+)\.(att[A-Za-z0-9]{14})\.(att[A-Za-z0-9]{14})\.([ld])$/.exec(id || '');
  if (!m || m[1] !== VERSION) return notFound();
  var L = m[2], D = m[3], which = m[4];
  var saved = await getBytes('logo/' + id);
  if (saved) return png(new Uint8Array(saved));
  var c = await partners(10 * 60e3);
  if (!c || !c.pairs || !c.pairs[L + '.' + D]) return notFound();
  var refresh = function () { return partners(0); };
  var lb = await original(L, c, refresh), db = D !== L ? await original(D, c, refresh) : null;
  if (!lb || (D !== L && !db)) return new Response('Logo not available right now', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  var out = null;
  try { out = balance(lb, db); } catch (e) { console.error('Logo balancing failed for ' + id + ': ' + e.message); }
  if (!out) {   /* can't balance this file: show the original */
    return new Response(null, { status: 302, headers: { Location: '/residency-photo/' + (which === 'd' ? D : L), 'Cache-Control': 'public, max-age=600' } });
  }
  var base = 'logo/' + VERSION + '.' + L + '.' + D + '.';
  await setBytes(base + 'l', out.light);
  if (out.dark) await setBytes(base + 'd', out.dark);
  return png(which === 'd' && out.dark ? out.dark : out.light);
}
