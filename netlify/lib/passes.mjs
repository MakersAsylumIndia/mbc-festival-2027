/* Passes, QR codes, login codes and sessions.

   Every Resident pass, child and Festival day pass gets a pass ID (e.g. P-7K2QF9AM)
   when the order is paid. The QR code holds only "MBC1.<pass id>.<signature>": no
   name, email or phone, and nobody can make a valid one without MBC_SECRET.

   Needs one Netlify environment variable: MBC_SECRET, a long random string
   (40+ characters). Changing it later breaks every QR code and claim link already
   sent, so set it once.

   Store keys (Netlify Blobs, same store as the orders):
     pass/<id>                 one pass: who, what it covers, when it was claimed
     unclaimed/<id>            a pass with an email that hasn't been claimed (for reminders)
     phone/<t:digits>          { emails }: whose passes carry this phone (logging in by phone)
     person/<email>            which passes and orders an email can see
     otp/<email>               the hashed 6-digit code, its expiry and tries
     otplock/<email>           one code check (or send) at a time per email
     revoked/<session id>      a session that logged out
     use/<id>/<day>/<point>    one check-in (meal, activity, entry) */
import crypto from 'node:crypto';
import { TICKETS, telKey, expName, oneStudio, slotsToPick } from './core.mjs';
import { getJSON, setJSON, remove, takeLock, dropLock } from './store.mjs';
import { hasSubs } from './submissions.mjs';
import { hasDrafts } from './drafts.mjs';

export function secret() { var s = process.env.MBC_SECRET || ''; return s.length >= 32 ? s : ''; }
/* never sign with an empty or short key: without MBC_SECRET nothing can be signed or checked */
function sig(kind, text, n) {
  var k = secret(); if (!k) throw new Error('MBC_SECRET is missing or too short.');
  return crypto.createHmac('sha256', k).update(kind + '|' + text).digest('base64url').slice(0, n || 16);
}
function same(a, b) { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); }

var ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function idFrom(b) { var s = ''; for (var i = 0; i < 8; i++) s += ABC[b[i] % ABC.length]; return 'P-' + s; }
export function newPassId() { return idFrom(crypto.randomBytes(8)); }
/* The same order always gets the same pass IDs, so two confirmations at the same moment
   can't hand out two different sets. Made with a secret key, so they can't be guessed. */
function passIdFor(orderId, kind, i) {
  var k = process.env.MBC_SECRET || process.env.RAZORPAY_KEY_SECRET || 'mbc-pass-ids';
  return idFrom(crypto.createHmac('sha256', k).update('pass|' + orderId + '|' + kind + '|' + i).digest());
}
export function normId(s) {
  s = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s[0] === 'P') s = s.slice(1);
  return /^[A-Z0-9]{8}$/.test(s) ? 'P-' + s : '';
}

/* what the QR code says, and the personal claim link in the pass email */
export function qrText(id) { return 'MBC1.' + id + '.' + sig('qr', id); }
export function readQr(text) {
  if (!secret()) return '';
  var m = /^MBC1\.(P-[A-Z0-9]{8})\.([A-Za-z0-9_-]{16})$/.exec(String(text || '').trim());
  return m && same(sig('qr', m[1]), m[2]) ? m[1] : '';
}
export function claimToken(id) { return id + '.' + sig('claim', id, 22); }
export function readClaim(t) {
  if (!secret()) return '';
  var m = /^(P-[A-Z0-9]{8})\.([A-Za-z0-9_-]{22})$/.exec(String(t || ''));
  return m && same(sig('claim', m[1], 22), m[2]) ? m[1] : '';
}
/* a link to the QR picture, for WhatsApp's image header (Meta fetches it) */
export function imageLink(id) { return siteUrl() + '/.netlify/functions/qr-image?t=' + encodeURIComponent(id + '.' + sig('img', id, 22)); }
export function readImageToken(t) {
  if (!secret()) return '';
  var m = /^(P-[A-Z0-9]{8})\.([A-Za-z0-9_-]{22})$/.exec(String(t || ''));
  return m && same(sig('img', m[1], 22), m[2]) ? m[1] : '';
}
export function siteUrl() { return (process.env.SITE_URL || process.env.URL || 'http://localhost:8888')   /* Netlify sets URL itself */.replace(/\/$/, ''); }
export function claimLink(id) { return siteUrl() + '/pass.html?c=' + encodeURIComponent(claimToken(id)); }

/* ---------- which days and checkpoints a pass covers ---------- */
export function daysFor(p) { return p.kind === 'day' ? (TICKETS.festivalDays[p.day] || []) : p.kind === 'role' ? (p.days || []).slice() : TICKETS.days.slice(); }
export function point(id) { return TICKETS.checkpoints.filter(function (c) { return c.id === id; })[0] || null; }

/* ---------- called once when an order is paid ---------- */
export function assignPasses(rec, orderId) {
  rec.residents.forEach(function (r, i) { r.pass = r.pass || passIdFor(orderId, 'r', i); });
  rec.children.forEach(function (k, i) { k.pass = k.pass || passIdFor(orderId, 'c', i); });
  rec.dayPasses.forEach(function (d, i) { d.pass = d.pass || passIdFor(orderId, 'd', i); });
}
export async function savePasses(orderId, rec) {
  var exps = TICKETS.experiments, test = !!rec.test, all = [];
  rec.residents.forEach(function (r) { var e = exps[r.experiment - 1], e2 = exps[r.experiment2 - 1];
    all.push({ id: r.pass, kind: 'resident', name: r.name, email: r.email, phone: r.phone, adult: !!r.adult,
      experiment: expName(e), expN: e ? r.experiment : 0, experiment2: expName(e2), expN2: e2 ? r.experiment2 : 0, studios: oneStudio(r) ? 1 : 2, meal: !!r.meal, stay: !!r.stay }); });
  rec.children.forEach(function (k) { all.push({ id: k.pass, kind: 'child', name: k.name, meal: !!k.meal, stay: !!k.stay }); });
  rec.dayPasses.forEach(function (d) { all.push({ id: d.pass, kind: 'day', name: d.name, email: d.email, phone: d.phone, day: d.day, meal: false }); });
  var flags = [];
  for (var i = 0; i < all.length; i++) {
    var p = Object.assign(all[i], { orderId: orderId, ref: rec.ref, test: test, claimedAt: null });
    var had = await getJSON('pass/' + p.id);
    if (!had) await setJSON('pass/' + p.id, p);
    else if (had.orderId !== orderId) { flags.push('Pass ID ' + p.id + ' (' + p.name + ') is already used by ' + had.ref + '.'); continue; }
    if (p.email) await addToPerson(p.email, { pass: p.id, phone: p.phone });
    if (p.kind === 'resident' && slotsToPick(p).length) await setJSON('nopick/' + p.id, { orderId: orderId });   /* residencies to pick later */
    if (p.email && !(had && had.claimedAt)) await setJSON('unclaimed/' + p.id, { orderId: orderId });   /* for claim reminders */
  }
  await addToPerson(rec.buyer.email, { buyer: orderId, whatsapp: !!rec.updates });
  return flags;
}
export async function addToPerson(email, add) {
  var key = 'person/' + String(email).toLowerCase(), p = (await getJSON(key)) || { passes: [], buyerOf: [] };
  if (add.pass && p.passes.indexOf(add.pass) < 0) p.passes.push(add.pass);
  if (add.buyer && p.buyerOf.indexOf(add.buyer) < 0) p.buyerOf.push(add.buyer);
  if (add.whatsapp) p.whatsapp = true;
  if (add.phone) p.phone = add.phone;
  await setJSON(key, p);
  if (add.pass && add.phone) await linkPhone(add.phone, email);
}

/* ---------- logging in with a phone number ----------
   phone/<t:digits> lists the emails whose passes carry that number. A list can go out of
   date (the buyer changes a number), so emailsForPhone only returns emails that still
   hold a pass with that number. */
export async function linkPhone(phone, email) {
  var k = telKey(phone); if (!k || !email) return;
  email = String(email).toLowerCase();
  var cur = (await getJSON('phone/' + k)) || { emails: [] };
  if (cur.emails.indexOf(email) < 0) { cur.emails.push(email); await setJSON('phone/' + k, cur); }
}
export async function emailsForPhone(phone) {
  var k = telKey(phone); if (!k) return [];
  var cur = await getJSON('phone/' + k), out = [];
  if (!cur) return [];
  for (var i = 0; i < cur.emails.length; i++) {
    var person = await getPerson(cur.emails[i]); if (!person) continue;
    for (var j = 0; j < person.passes.length; j++) {
      var p = await getJSON('pass/' + person.passes[j]);
      if (p && !p.void && p.email === cur.emails[i] && telKey(p.phone) === k) { out.push(cur.emails[i]); break; }
    }
  }
  return out;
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
/* any: send a code to any email (someone saving their first draft: they have nothing yet) */
export async function makeCode(email, any) {
  email = String(email).toLowerCase();
  var l = await takeLock('otplock/' + email, 10e3, 300);
  if (!l) return { wait: RESEND_S };   /* another request for this email right now */
  try { return await makeCodeNow(email, any); } finally { await dropLock(l); }
}
async function makeCodeNow(email, any) {
  var person = await getJSON('person/' + email);
  var now = Date.now(), old = (await getJSON('otp/' + email)) || {};
  var sends = (old.sends || []).filter(function (t) { return now - t < 3600e3; });
  if (sends.length && now - sends[sends.length - 1] < RESEND_S * 1000) return { wait: RESEND_S };
  if (sends.length >= PER_HOUR) return { wait: 3600 };
  /* emails with no pass (and no form sent or draft saved on the website) get the same waits as real ones (so the answers give nothing away), but no code */
  if (!any && !person && !isTeam(email) && !(await hasSubs(email)) && !(await hasDrafts(email))) { sends.push(now); await setJSON('otp/' + email, { sends: sends }); return { skip: true }; }
  var code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  sends.push(now);
  await setJSON('otp/' + email, { h: codeHash(email, code), x: now + CODE_MIN * 60e3, tries: 0, sends: sends });
  return { code: code, person: person };
}
/* Codes are checked one at a time per email: a request that arrives while another is
   being checked is turned away without looking at the code, so sending many guesses at
   once doesn't get round the 5-try limit. */
export async function checkCode(email, code) {
  email = String(email).toLowerCase();
  var l = await takeLock('otplock/' + email, 10e3, 300);
  if (!l) return { ok: false, busy: true, message: 'One moment: a code for this email is being checked. Try again.' };
  try { return await checkCodeNow(email, code); } finally { await dropLock(l); }
}
async function checkCodeNow(email, code) {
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

/* ---------- session cookie (HttpOnly, signed; 30 days, team 7 days) ----------
   Each login gets its own session id; logging out records it as ended, so a copied
   cookie stops working too. */
var COOKIE = 'mbc_s', DAYS = 7, TEAM_DAYS = 7;   /* a login lasts 7 days on that device, then log in again */
export function sessionCookie(email) {
  email = String(email).toLowerCase();
  var days = isTeam(email) ? TEAM_DAYS : DAYS;
  var body = Buffer.from(JSON.stringify({ e: email, x: Date.now() + days * 864e5, i: crypto.randomBytes(12).toString('base64url') })).toString('base64url');
  return COOKIE + '=' + body + '.' + sig('s', body, 43) + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + days * 86400;
}
export function clearCookie() { return COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'; }
export async function readSession(req) {
  if (!secret()) return null;
  var m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([A-Za-z0-9_-]+)\\.([A-Za-z0-9_-]+)').exec(req.headers.get('cookie') || '');
  if (!m || !same(sig('s', m[1], 43), m[2])) return null;
  try { var s = JSON.parse(Buffer.from(m[1], 'base64url').toString()); } catch (e) { return null; }
  if (!s || !s.i || !(s.x > Date.now())) return null;   /* sessions from before session ids: log in again */
  if (await getJSON('revoked/' + s.i)) return null;
  return { email: s.e, team: isTeam(s.e), sid: s.i, x: s.x };
}
/* log out: this session stops working everywhere, even if the cookie was copied */
export async function endSession(req) {
  var s = await readSession(req);
  if (s) await setJSON('revoked/' + s.sid, { x: s.x });
}

export function mask(email) {
  var p = String(email).split('@'); if (p.length !== 2) return '';
  var u = p[0], d = p[1].split('.');
  return u.slice(0, Math.min(2, u.length - 1)) + '•••@' + d[0].slice(0, 1) + '•••.' + d.slice(1).join('.');
}
export function todayIST() { return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); }
