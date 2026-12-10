/* One photo for a form, after submit-form.mjs saved the written part.
   POST ?id=<reference>&exp=<ms>&sig=<from submit-form>&kind=<photos kind>
   APP- (proposals) host / work / space / cohost (with &who=<the co-host's email>), SPC- (studio offers) space, NOM- (nominations)
   project, SPK- (speakers) speaker.
   body: the image itself (the browser has already shrunk it and turned it into WebP, or JPEG
   where the browser can't make WebP). Up to 4 MB.
   The photo goes straight into the answer's row in Airtable (a proposal's space photos into
   its linked Space offers row). It's never put on the website from here. Only as many photos as the application
   said it would send are accepted.
   Where the form allows it (a photos question with video: true in forms-config.js: workshop,
   space, project and product photos), a short video clip is taken too: MP4, MOV or WebM, sent as
   it is (not shrunk), within the same 4 MB. Photos of people (host, co-host, speaker) and logos
   stay photos. */
import crypto from 'node:crypto';
import { json } from '../lib/core.mjs';
import { getJSON, setJSON, takeLock, dropLock } from '../lib/store.mjs';
import { secret } from '../lib/passes.mjs';
import { uploadAppPhoto, picTag } from '../lib/airtable.mjs';
import { limited } from '../lib/limit.mjs';
import { uploadSig } from '../lib/forms.mjs';
import FORMS from '../../site/forms-config.js';

/* the kinds of photos that may be short video clips instead */
var CLIP_KINDS = {};
Object.keys(FORMS.forms).forEach(function (k) { FORMS.fields(FORMS.forms[k]).forEach(function (x) { if (x.t === 'photos' && x.video) CLIP_KINDS[x.kind] = 1; }); });

var MAX = 4 * 1024 * 1024;
/* what the bytes really are (not what the browser says) */
function sniff(b) {
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { type: 'image/webp', ext: 'webp' };
  if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return { type: 'image/jpeg', ext: 'jpg' };
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return { type: 'image/png', ext: 'png' };
  if (b.length > 12 && String.fromCharCode(b[4], b[5], b[6], b[7]) === 'ftyp') {
    var brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (/^(avif|avis|heic|heix|hevc|heim|heis|mif1|msf1)$/.test(brand)) return null;
    return brand === 'qt  ' ? { type: 'video/quicktime', ext: 'mov', video: true } : { type: 'video/mp4', ext: 'mp4', video: true };
  }
  if (b.length > 4 && b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return { type: 'video/webm', ext: 'webm', video: true };
  return null;
}
function same(a, b) { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); }

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('apply-photo', req, context); if (lim) return lim;
  var u = new URL(req.url), id = String(u.searchParams.get('id') || ''), exp = +u.searchParams.get('exp') || 0, kind = u.searchParams.get('kind');
  if (!secret() || !/^(APP|SPC|NOM|SPK|MKT)-[0-9A-F]{8}$/.test(id) || !same(u.searchParams.get('sig') || '', uploadSig(id, exp))) return json(403, { ok: false, message: 'This upload link isn\'t valid.' });
  if (Date.now() > exp) return json(403, { ok: false, message: 'This upload link has expired. Email the photos to us instead, with your reference ' + id + '.' });
  /* which photos each kind of form sends: residency proposals (APP-) host / work, studio
     offers (SPC-) space, award nominations (NOM-) project, speakers (SPK-) speaker */
  var kinds = { APP: ['host', 'work', 'space', 'cohost'], SPC: ['space'], NOM: ['project'], SPK: ['speaker'], MKT: ['logo', 'products'] }[id.slice(0, 3)];
  if (kinds.indexOf(kind) < 0) return json(400, { ok: false, message: 'Unknown photo type.' });

  var len = +(req.headers.get('content-length') || 0);
  if (len > MAX) return json(413, { ok: false, message: 'That file is too big (over 4 MB). Shrink the photo, or trim the video.' });
  var bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX) return json(413, { ok: false, message: 'That file is too big (over 4 MB). Shrink the photo, or trim the video.' });
  if (bytes.length < 200) return json(400, { ok: false, message: 'That photo arrived empty. Try again.' });
  var t = sniff(bytes);
  if (!t || (t.video && !CLIP_KINDS[kind])) return json(415, { ok: false, message: CLIP_KINDS[kind] ? 'That file isn\'t a photo or video we can read (JPEG, PNG, WebP, MP4, MOV or WebM).' : 'That file isn\'t a photo we can read (WebP, JPEG or PNG).' });

  /* one photo at a time per application, so the count can't be overrun */
  var lock = await takeLock('lock/' + id, 60e3, 200);
  if (!lock) return json(409, { ok: false, busy: true, message: 'Another photo is still uploading. Try again in a moment.' });
  try {
    var a = await getJSON('apply/' + id);
    if (!a) return json(404, { ok: false, message: 'Application not found.' });
    if (!a.expect[kind] || a.got[kind] >= a.expect[kind]) return json(409, { ok: false, message: 'All the photos for this application have already arrived.' });
    /* a co-host's photo: they must be on the proposal; the file name carries a tag of their email,
       so the website can match photo to co-host (catalog.mjs) without showing the email */
    var who = String(u.searchParams.get('who') || '').trim().toLowerCase(), cos = (a.data && a.data.coHosts) || [], ci = -1;
    if (kind === 'cohost') { cos.forEach(function (p, i) { if (p.email === who) ci = i; }); if (ci < 0) return json(400, { ok: false, message: 'That co-host isn\'t on this proposal.' }); }
    var n = a.got[kind] + 1, name = kind === 'cohost' ? 'cohost-' + picTag(who) + '-' + id.toLowerCase() + '.' + t.ext : (kind === 'host' || kind === 'speaker' ? kind + '-' : (kind === 'work' ? 'workshop' : kind) + '-' + n + '-') + id.toLowerCase() + '.' + t.ext;
    try { await uploadAppPhoto((a.records && a.records[kind]) || a.recordId, kind, bytes, t.type, name); }
    catch (e) {
      console.error('Airtable photo upload failed for ' + id + ': ' + e.message);
      return json(503, { ok: false, message: 'We couldn\'t save that photo just now. Try again in a minute.' });
    }
    a.got[kind] = n;
    if (ci >= 0) cos[ci].photo = true;
    await setJSON('apply/' + id, a);
    return json(200, { ok: true, kind: kind, got: a.got, expect: a.expect });
  } finally {
    await dropLock(lock);
  }
}
