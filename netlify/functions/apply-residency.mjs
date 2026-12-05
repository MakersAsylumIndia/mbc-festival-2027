/* A Studio Experiment (residency) proposal from apply.html.
   POST { name, email, phone, links: [..], bio, title, about, ranBefore, before, fixed, perHead,
          seats, outcome, space: 'yes'|'no'|'unsure', spaceWhere, spaceAbout,
          photos: { host: 1, work: n }, consent: true, website: '' }
   → { ok, id, upload: { exp, sig } }
   The written part goes to the Airtable table "Residency applications" (status New) and a
   copy is kept in Netlify Blobs (apply/<id>). The photos come next, one call each, to
   apply-photo.mjs, carrying the signature returned here (good for 3 hours, this application only).
   Nothing here is shown on the website: the team reviews it in Airtable.
   `website` is a field people never see: a bot that fills it in gets a polite "thanks" and
   nothing is saved. */
import crypto from 'node:crypto';
import { json, TICKETS, phoneKey } from '../lib/core.mjs';
import { setJSON } from '../lib/store.mjs';
import { secret } from '../lib/passes.mjs';
import { configured, pushApplication } from '../lib/airtable.mjs';
import { sendApplicationEmail, mailReady } from '../lib/notify.mjs';
import { limited } from '../lib/limit.mjs';

var EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
function clean(s, max) { return String(s == null ? '' : s).replace(/\s+$/g, '').replace(/^\s+/, '').slice(0, max || 200); }
function whole(n) { var v = Number(String(n == null ? '' : n).replace(/[,\s₹]/g, '')); return isFinite(v) && v >= 0 && Math.floor(v) === v ? v : NaN; }
export function uploadSig(id, exp) { return crypto.createHmac('sha256', secret()).update('apply|' + id + '|' + exp).digest('hex'); }
export function todayIST(now) { return new Date((now || globalThis.__MBC_NOW || Date.now()) + 5.5 * 3600e3).toISOString().slice(0, 10); }

/* returns { errors } or the cleaned application */
export function checkApplication(b) {
  var e = [], W = TICKETS.applications.workPhotos;
  var a = {
    name: clean(b.name, 80), email: clean(b.email, 120).toLowerCase(), phone: clean(b.phone, 24), bio: clean(b.bio, 800),
    links: (Array.isArray(b.links) ? b.links : String(b.links || '').split(/\s+/)).map(function (l) { return clean(l, 300); }).filter(Boolean).slice(0, 6),
    title: clean(b.title, 100), about: clean(b.about, 4000), ranBefore: b.ranBefore === true || b.ranBefore === 'yes', before: clean(b.before, 1500),
    fixed: whole(b.fixed), perHead: whole(b.perHead), seats: whole(b.seats), outcome: clean(b.outcome, 2000),
    space: ['yes', 'no', 'unsure'].indexOf(b.space) >= 0 ? b.space : '', spaceWhere: clean(b.spaceWhere, 200), spaceAbout: clean(b.spaceAbout, 1500)
  };
  var ph = b.photos || {}, host = +ph.host || 0, work = +ph.work || 0;
  if (a.name.length < 2) e.push('Add your name.');
  if (!EMAIL.test(a.email)) e.push('Add a valid email.');
  if (!phoneKey(a.phone)) e.push('Add a phone number.');
  if (!a.links.length) e.push('Add at least one link: LinkedIn, Instagram, a website or anything that shows your work.');
  if (a.links.some(function (l) { return !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(l); })) e.push('Each link should be a full web address, starting with https://');
  if (a.bio.length < 20) e.push('Write a few lines about yourself.');
  if (host !== 1) e.push('Add a photo of yourself.');
  if (a.title.length < 3) e.push('Give your residency a title.');
  if (a.about.length < 40) e.push('Tell us what the residency is about (a few sentences at least).');
  if (!a.ranBefore) a.before = '';
  if (isNaN(a.fixed) || a.fixed > 10000000) e.push('Fixed cost: a whole number of rupees (0 if there is none).');
  if (isNaN(a.perHead) || a.perHead > 1000000) e.push('Cost per participant: a whole number of rupees (0 if there is none).');
  if (isNaN(a.seats) || a.seats < 1 || a.seats > 100) e.push('Maximum seats: a number from 1 to 100.');
  if (a.outcome.length < 20) e.push('Tell us what participants should come away with.');
  if (!a.space) e.push('Tell us whether you have a space to host it.');
  if (a.space === 'yes' && a.spaceWhere.length < 3) e.push('Tell us where your space is.');
  if (a.space !== 'yes') { a.spaceWhere = a.space === 'unsure' ? a.spaceWhere : ''; a.spaceAbout = a.space === 'unsure' ? a.spaceAbout : ''; }
  if (work && (work < W.min || work > W.max)) e.push('Workshop photos: none, or between ' + W.min + ' and ' + W.max + '.');
  if (b.consent !== true) e.push('Tick the box to say we may contact you and, if your residency is accepted, show it on the website.');
  if (e.length) return { errors: e };
  a.photos = host + work; a.expect = { host: host, work: work };
  return a;
}

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('apply-residency', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'That didn\'t arrive properly. Try again.' }); }
  if (todayIST() > TICKETS.applications.closes) return json(409, { ok: false, message: 'Applications closed on ' + TICKETS.applications.closes + '.' });
  if (b && b.website) return json(200, { ok: true, id: 'APP-' + crypto.randomBytes(3).toString('hex').toUpperCase(), upload: null });   /* a bot */
  if (!secret()) return json(503, { ok: false, message: 'Applications aren\'t switched on yet. Email us instead.' });
  if (!configured()) return json(503, { ok: false, message: 'Applications aren\'t switched on yet. Email us instead.' });

  var a = checkApplication(b || {});
  if (a.errors) return json(422, { ok: false, errors: a.errors, message: a.errors[0] });
  a.id = 'APP-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  a.at = new Date().toISOString();
  try { a.recordId = await pushApplication(a); }
  catch (e) {
    console.error('Airtable application failed: ' + e.message);
    return json(503, { ok: false, message: 'We couldn\'t save your application just now. Wait a minute and press Send again; nothing you typed is lost.' });
  }
  a.got = { host: 0, work: 0 };
  await setJSON('apply/' + a.id, a);
  if (mailReady() || globalThis.__MBC_MAIL) {
    try { await sendApplicationEmail(a.email, a.name, a.title, a.id); } catch (e) { console.error('Application email failed for ' + a.id); }
  }
  var exp = Date.now() + 3 * 3600e3;
  return json(200, { ok: true, id: a.id, upload: { exp: exp, sig: uploadSig(a.id, exp) } });
}
