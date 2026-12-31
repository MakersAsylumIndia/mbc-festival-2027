/* Rate limits: how often one visitor (one internet address) may call a function.
   Too many calls in the window get "429 Too many requests" and a polite message.

   Each allowed call leaves one small marker in the store,
     rate/<function>/<window>/<visitor>/<random>
   and a call is allowed while there are fewer markers than the limit. One marker per
   call (never a shared counter) means calls at the same moment can't overwrite each
   other's count; a burst can still get a few calls past the limit before the markers
   show up. reconcile.mjs clears old markers. The visitor's address is stored only as a
   one-way hash.

   Netlify's own rate limiting would need every function moved to a new web address
   (it requires a custom path), and the free plan allows only 2 such rules, so this
   is done here instead. */
import crypto from 'node:crypto';
import { json } from './core.mjs';
import { listKeys, setJSON } from './store.mjs';

/* calls per visitor per window */
export var LIMITS = {
  'create-order':   { max: 20,  min: 10 },
  'verify-payment': { max: 40,  min: 10 },
  'check-coupon':   { max: 20,  min: 10 },
  'send-code':      { max: 20,  min: 10 },
  'verify-code':    { max: 30,  min: 10 },
  'me':             { max: 300, min: 10 },
  'update-ticket':  { max: 30,  min: 10 },
  'whatsapp-optin': { max: 20,  min: 10 },
  'pick-residency': { max: 20,  min: 10 },
  'qr-image':       { max: 100, min: 10 },
  'logout':         { max: 30,  min: 10 },
  'apply-photo':    { max: 60,  min: 10 },
  'submit-form':    { max: 8,   min: 10 },
  'draft':          { max: 120, min: 10 },
  'feedback':       { max: 10,  min: 10 },
  'stall-pay':      { max: 30,  min: 10 },
  /* the Ask MBC chat (each question costs Anthropic credits): per visitor per hour, and for the
     whole site per hour (checked with one shared name, 'all') */
  'chat':           { max: 40,  min: 60 },
  'chat-all':       { max: 300, min: 60 },
  /* team scanner: counted per team member, not per address (the whole team shares the venue Wi-Fi) */
  'team':           { max: 1500, min: 10 },
  'team-cancel':    { max: 120, min: 10 },
  'team-free':      { max: 120, min: 10 },
  'team-orders':    { max: 60,  min: 10 },
  'team-passes':    { max: 60,  min: 10 },
  'team-photos':    { max: 400, min: 10 },
  'team-usage':     { max: 60,  min: 10 }
};

export function visitor(req, context) {
  var ip = (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || 'unknown';
  return crypto.createHash('sha256').update('mbc|' + String(ip).split(',')[0].trim()).digest('base64url').slice(0, 16);
}

/* returns a 429 Response when over the limit, otherwise null (and records this call).
   who: defaults to the visitor's address; the team scanner passes the team member's email. */
export async function limited(name, req, context, who) {
  if (globalThis.__MBC_RATE === false) return null;   /* the local tests switch it off, except the rate-limit test */
  var L = LIMITS[name]; if (!L) return null;
  var win = Math.floor(Date.now() / (L.min * 60e3));
  var id = who ? crypto.createHash('sha256').update('mbc|' + who).digest('base64url').slice(0, 16) : visitor(req, context);
  var prefix = 'rate/' + name + '/' + win + '/' + id + '/';
  try {
    var n = (await listKeys(prefix)).length;
    if (n >= L.max) return json(429, { ok: false, message: 'Too many tries from this connection. Wait ' + L.min + ' minutes and try again.' });
    await setJSON(prefix + Math.random().toString(36).slice(2, 10), 1);
  } catch (e) {
    console.error('Rate limit check failed: ' + (e && e.name));   /* the store hiccuped: let the call through */
  }
  return null;
}

/* the window a marker belongs to, and how long that window is (for cleaning up) */
export function markerAge(key) {
  var p = key.split('/'), L = LIMITS[p[1]];
  if (!L) return Infinity;
  return Date.now() - (+p[2] + 1) * L.min * 60e3;
}
