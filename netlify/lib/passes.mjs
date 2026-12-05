/* Passes, QR codes, login codes and sessions.

   Every Resident pass, child and Festival day pass gets a pass ID (e.g. P-7K2QF9AM)
   when the order is paid. The QR code holds only "MBC1.<pass id>.<signature>": no
   name, email or phone, and nobody can make a valid one without MBC_SECRET.

   Needs one Netlify environment variable: MBC_SECRET, a long random string
   (40+ characters). Changing it later breaks every QR code and claim link already
   sent, so set it once.

   Store keys (Netlify Blobs, same store as the orders):
     pass/<id>                 one pass: who, what it covers, when it was claimed
     person/<email>            which passes and orders an email can see
     otp/<email>               the hashed 6-digit code, its expiry and tries
     use/<id>/<day>/<point>    one check-in (meal, activity, entry) */
import crypto from 'node:crypto';
import { TICKETS } from './core.mjs';
import { getJSON, setJSON, remove } from './store.mjs';

export function secret() { var s = process.env.MBC_SECRET || ''; return s.length >= 32 ? s : ''; }
function sig(kind, text, n) { return crypto.createHmac('sha256', secret()).update(kind + '|' + text).digest('base64url').slice(0, n || 16); }
function same(a, b) { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); }

var ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newPassId() {
  var b = crypto.randomBytes(8), s = '';
  for (var i = 0; i < 8; i++) s += ABC[b[i] % ABC.length];
  return 'P-' + s;
}
export function normId(s) {
  s = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s[0] === 'P') s = s.slice(1);
  return /^[A-Z0-9]{8}$/.test(s) ? 'P-' + s : '';
}

/* what the QR code says, and the personal claim link in the pass email */
export function qrText(id) { return 'MBC1.' + id + '.' + sig('qr', id); }
export function readQr(text) {
  var m = /^MBC1\.(P-[A-Z0-9]{8})\.([A-Za-z0-9_-]{16})$/.exec(String(text || '').trim());
  return m && same(sig('qr', m[1]), m[2]) ? m[1] : '';
}
export function claimToken(id) { return id + '.' + sig('claim', id, 22); }
export function readClaim(t) {
  var m = /^(P-[A-Z0-9]{8})\.([A-Za-z0-9_-]{22})$/.exec(String(t || ''));
  return m && same(sig('claim', m[1], 22), m[2]) ? m[1] : '';
}
/* a link to the QR picture, for WhatsApp's image header (Meta fetches it) */
export function imageLink(id) { return siteUrl() + '/.netlify/functions/qr-image?t=' + encodeURIComponent(id + '.' + sig('img', id, 22)); }
export function readImageToken(t) {
  var m = /^(P-[A-Z0-9]{8})\.([A-Za-z0-9_-]{22})$/.exec(String(t || ''));
  return m && same(sig('img', m[1], 22), m[2]) ? m[1] : '';
}
export function siteUrl() { return (process.env.SITE_URL || process.env.URL || 'http://localhost:8888')   /* Netlify sets URL itself */.replace(/\/$/, ''); }
export function claimLink(id) { return siteUrl() + '/pass.html?c=' + encodeURIComponent(claimToken(id)); }

/* ---------- which days and checkpoints a pass covers ---------- */
export function daysFor(p) { return p.kind === 'day' ? (TICKETS.festivalDays[p.day] || []) : TICKETS.days.slice(); }
export function point(id) { return TICKETS.checkpoints.filter(function (c) { return c.id === id; })[0] || null; }

/* ---------- called once when an order is paid ---------- */
export function assignPasses(rec) {
  rec.residents.forEach(function (r) { r.pass = r.pass || newPassId(); });
  rec.children.forEach(function (k) { k.pass = k.pass || newPassId(); });
  rec.dayPasses.forEach(function (d) { d.pass = d.pass || newPassId(); });
}
export async function savePasses(orderId, rec) {
  var exps = TICKETS.experiments, test = !!rec.test, all = [];
  rec.residents.forEach(function (r) { var e = exps[r.experiment - 1];
    all.push({ id: r.pass, kind: 'resident', name: r.name, email: r.email, phone: r.phone, adult: !!r.adult,
      experiment: e ? e.name + ' · ' + e.theme : '', meal: !!r.meal, stay: !!r.stay }); });
  rec.children.forEach(function (k) { all.push({ id: k.pass, kind: 'child', name: k.name, meal: !!k.meal, stay: !!k.stay }); });
  rec.dayPasses.forEach(function (d) { all.push({ id: d.pass, kind: 'day', name: d.name, email: d.email, phone: d.phone, day: d.day, meal: false }); });
  for (var i = 0; i < all.length; i++) {
    var p = Object.assign(all[i], { orderId: orderId, ref: rec.ref, test: test, claimedAt: null });
    if (!(await getJSON('pass/' + p.id))) await setJSON('pass/' + p.id, p);
    if (p.email) await addToPerson(p.email, { pass: p.id, phone: p.phone });
  }
  await addToPerson(rec.buyer.email, { buyer: orderId, whatsapp: !!rec.updates });
}
async function addToPerson(email, add) {
  var key = 'person/' + String(email).toLowerCase(), p = (await getJSON(key)) || { passes: [], buyerOf: [] };
  if (add.pass && p.passes.indexOf(add.pass) < 0) p.passes.push(add.pass);
  if (add.buyer && p.buyerOf.indexOf(add.buyer) < 0) p.buyerOf.push(add.buyer);
  if (add.whatsapp) p.whatsapp = true;
  if (add.phone) p.phone = add.phone;
  await setJSON(key, p);
}
export async function getPerson(email) { return getJSON('person/' + String(email).toLowerCase()); }
export async function setPerson(email, p) { return setJSON('person/' + String(email).toLowerCase(), p); }
export async function dropFromPerson(email, passId) {
  var key = 'person/' + String(email).toLowerCase(), p = await getJSON(key);
  if (!p) return;
  p.passes = p.passes.filter(function (x) { return x !== passId; });
  if (!p.passes.length && !p.buyerOf.length) await remove(key); else await setJSON(key, p);
}
export async function movePass(passId, oldEmail, newEmail, phone) { await dropFromPerson(oldEmail, passId); await addToPerson(newEmail, { pass: passId, phone: phone }); }

/* ---------- team: emails listed in Netlify env MBC_TEAM ---------- */
export function isTeam(email) {
  email = String(email || '').toLowerCase();
  return !!email && String(process.env.MBC_TEAM || '').toLowerCase().split(/[\s,;]+/).indexOf(email) >= 0;
}

/* ---------- 6-digit login codes ---------- */
var CODE_MIN = 10, TRIES = 5, RESEND_S = 30, PER_HOUR = 6;
function codeHash(email, code) { return sig('otp', email + '|' + code, 43); }
/* returns { code } to send, or { wait: seconds }, or { skip: true } when the email has nothing to log in to */
export async function makeCode(email) {
  email = String(email).toLowerCase();
  var person = await getJSON('person/' + email);
  var now = Date.now(), old = (await getJSON('otp/' + email)) || {};
  var sends = (old.sends || []).filter(function (t) { return now - t < 3600e3; });
  if (sends.length && now - sends[sends.length - 1] < RESEND_S * 1000) return { wait: RESEND_S };
  if (sends.length >= PER_HOUR) return { wait: 3600 };
  /* emails with no pass get the same waits as real ones (so the answers give nothing away), but no code */
  if (!person && !isTeam(email)) { sends.push(now); await setJSON('otp/' + email, { sends: sends }); return { skip: true }; }
  var code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  sends.push(now);
  await setJSON('otp/' + email, { h: codeHash(email, code), x: now + CODE_MIN * 60e3, tries: 0, sends: sends });
  return { code: code, person: person };
}
export async function checkCode(email, code) {
  email = String(email).toLowerCase();
  var o = await getJSON('otp/' + email);
  if (!o || !o.h) return { ok: false, message: 'That code has expired. Ask for a new one.' };
  if (Date.now() > o.x) { await setJSON('otp/' + email, { sends: o.sends }); return { ok: false, message: 'That code has expired. Ask for a new one.' }; }
  if (o.tries >= TRIES) return { ok: false, message: 'Too many wrong tries. Ask for a new code.' };
  if (!same(codeHash(email, String(code)), o.h)) {
    o.tries++; await setJSON('otp/' + email, o);
    return { ok: false, message: o.tries >= TRIES ? 'Too many wrong tries. Ask for a new code.' : 'That code isn\'t right. Check the email and try again.' };
  }
  await setJSON('otp/' + email, { sends: o.sends });   /* a code works once */
  return { ok: true };
}

/* ---------- session cookie (HttpOnly, signed, 30 days) ---------- */
var COOKIE = 'mbc_s', DAYS = 30;
export function sessionCookie(email) {
  var body = Buffer.from(JSON.stringify({ e: String(email).toLowerCase(), x: Date.now() + DAYS * 864e5 })).toString('base64url');
  return COOKIE + '=' + body + '.' + sig('s', body, 43) + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + DAYS * 86400;
}
export function clearCookie() { return COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'; }
export function readSession(req) {
  if (!secret()) return null;
  var m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([A-Za-z0-9_-]+)\\.([A-Za-z0-9_-]+)').exec(req.headers.get('cookie') || '');
  if (!m || !same(sig('s', m[1], 43), m[2])) return null;
  try { var s = JSON.parse(Buffer.from(m[1], 'base64url').toString()); } catch (e) { return null; }
  return s && s.x > Date.now() ? { email: s.e, team: isTeam(s.e) } : null;
}

export function mask(email) {
  var p = String(email).split('@'); if (p.length !== 2) return '';
  var u = p[0], d = p[1].split('.');
  return u.slice(0, Math.min(2, u.length - 1)) + '•••@' + d[0].slice(0, 1) + '•••.' + d.slice(1).join('.');
}
export function todayIST() { return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); }
