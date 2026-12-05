/* A studio or space offered for Studio Experiments, from host.html.
   POST { name, address, lat, lng, mapLink, desc, capacity, facilities: [..], equipment,
          contact, role, email, phone, photos: n, consent: true, website: '' }
   → { ok, id, upload: { exp, sig } }
   Location: a pin dropped on the map (lat, lng) or a pasted map link, or both. A pasted link
   that has coordinates in it (most full Google Maps links do) fills in lat/lng when there's
   no pin.
   The written part goes to the Airtable table "Space offers" (status New) and a copy is kept
   in Netlify Blobs (apply/<id>). The photos follow, one call each, to apply-photo.mjs with
   kind=space and the signature returned here (good for 3 hours, this offer only).
   Nothing here is shown on the website: the team reviews it in Airtable.
   `website` is a field people never see: a bot that fills it in gets a polite "thanks" and
   nothing is saved. */
import crypto from 'node:crypto';
import { json, TICKETS, phoneKey } from '../lib/core.mjs';
import { setJSON } from '../lib/store.mjs';
import { secret } from '../lib/passes.mjs';
import { configured, pushSpaceOffer } from '../lib/airtable.mjs';
import { sendSpaceEmail, mailReady } from '../lib/notify.mjs';
import { limited } from '../lib/limit.mjs';
import { uploadSig, todayIST } from './apply-residency.mjs';

var EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
function clean(s, max) { return String(s == null ? '' : s).trim().slice(0, max || 200); }
function whole(n) { var v = Number(String(n == null ? '' : n).replace(/[,\s]/g, '')); return String(n == null ? '' : n).trim() !== '' && isFinite(v) && Math.floor(v) === v ? v : NaN; }
/* somewhere in or around India (keeps out typos like a swapped latitude and longitude) */
function inIndia(lat, lng) { return lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 97.5; }
function round6(n) { return Math.round(n * 1e6) / 1e6; }

/* coordinates written in a map link: …/@15.61,73.85,17z  ?q=15.61,73.85  !3d15.61!4d73.85  ?mlat=…&mlon=… */
export function coordsFromLink(url) {
  var s = decodeURIComponent(String(url || '')), m;
  if ((m = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/))) return [+m[1], +m[2]];
  if ((m = s.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/))) return [+m[1], +m[2]];
  if ((m = s.match(/[?&](?:q|query|ll|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/))) return [+m[1], +m[2]];
  if ((m = s.match(/[?&]mlat=(-?\d{1,2}\.\d+)&mlon=(-?\d{1,3}\.\d+)/))) return [+m[1], +m[2]];
  return null;
}

/* returns { errors } or the cleaned offer */
export function checkOffer(b) {
  var e = [], C = TICKETS.spaces, P = C.photos;
  var s = {
    name: clean(b.name, 100), address: clean(b.address, 400), mapLink: clean(b.mapLink, 500),
    desc: clean(b.desc, 3000), capacity: whole(b.capacity), equipment: clean(b.equipment, 3000),
    facilities: (Array.isArray(b.facilities) ? b.facilities : []).filter(function (f, i, a) { return C.facilities.indexOf(f) >= 0 && a.indexOf(f) === i; }),
    contact: clean(b.contact, 80), role: clean(b.role, 80), email: clean(b.email, 120).toLowerCase(), phone: clean(b.phone, 24),
    lat: null, lng: null
  };
  var photos = +b.photos || 0;
  if (s.name.length < 2) e.push('Give the space a name.');
  if (s.address.length < 5) e.push('Add the address or area of the space.');
  var hasPin = b.lat !== null && b.lat !== undefined && b.lat !== '' && b.lng !== null && b.lng !== undefined && b.lng !== '';
  if (hasPin) {
    var la = +b.lat, ln = +b.lng;
    if (!inIndia(la, ln)) e.push('The pin on the map is outside India. Move it to the space.');
    else { s.lat = round6(la); s.lng = round6(ln); }
  }
  if (s.mapLink && !/^https:\/\/[^\s.\/]+\.[^\s]+$/i.test(s.mapLink)) e.push('The map link should be a full web address, starting with https://');
  if (!hasPin && !s.mapLink) e.push('Show us where the space is: drop a pin on the map or paste a map link.');
  if (!hasPin && s.mapLink) { var c = coordsFromLink(s.mapLink); if (c && inIndia(c[0], c[1])) { s.lat = round6(c[0]); s.lng = round6(c[1]); } }
  if (s.desc.length < 40) e.push('Describe the space (a few sentences at least).');
  if (isNaN(s.capacity) || s.capacity < 1 || s.capacity > 1000) e.push('How many people it can host: a number from 1 to 1000.');
  if (s.equipment.length < 10) e.push('Tell us what equipment and tools the space has or can provide.');
  if (s.contact.length < 2) e.push('Add the contact person\'s name.');
  if (!EMAIL.test(s.email)) e.push('Add a valid email.');
  if (!phoneKey(s.phone)) e.push('Add a phone number.');
  if (photos < P.min || photos > P.max) e.push('Photos of the space: between ' + P.min + ' and ' + P.max + '.');
  if (b.consent !== true) e.push('Tick the box to say we may contact you about the space.');
  if (e.length) return { errors: e };
  s.photos = photos; s.expect = { space: photos };
  return s;
}

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('offer-space', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'That didn\'t arrive properly. Try again.' }); }
  if (todayIST() > TICKETS.spaces.closes) return json(409, { ok: false, message: 'Studio offers closed on ' + TICKETS.spaces.closes + '.' });
  if (b && b.website) return json(200, { ok: true, id: 'SPC-' + crypto.randomBytes(4).toString('hex').toUpperCase(), upload: null });   /* a bot */
  if (!secret() || !configured()) return json(503, { ok: false, message: 'This form isn\'t switched on yet. Email us instead.' });

  var s = checkOffer(b || {});
  if (s.errors) return json(422, { ok: false, errors: s.errors, message: s.errors[0] });
  s.id = 'SPC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  s.at = new Date().toISOString();
  try { s.recordId = await pushSpaceOffer(s); }
  catch (e) {
    console.error('Airtable space offer failed: ' + e.message);
    return json(503, { ok: false, message: 'We couldn\'t save your offer just now. Wait a minute and press Send again; nothing you typed is lost.' });
  }
  s.got = { space: 0 };
  await setJSON('apply/' + s.id, s);
  if (mailReady() || globalThis.__MBC_MAIL) {
    try { await sendSpaceEmail(s.email, s.contact, s.name, s.id); } catch (e) { console.error('Space offer email failed for ' + s.id); }
  }
  var exp = Date.now() + 3 * 3600e3;
  return json(200, { ok: true, id: s.id, upload: { exp: exp, sig: uploadSig(s.id, exp) } });
}
