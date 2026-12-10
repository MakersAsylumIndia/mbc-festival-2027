/* Feedback: right after someone sends a form or pays (tickets, a stall fee), the page asks them
   once to rate it (1 to 5) and say what they liked or what we could do better. It goes to the
   "Feedback" table in Airtable.

   - Only someone who just did the action can rate it: the answer to the form or payment carries
     a signed token (fbToken) naming the action, its reference, and the person's name and email.
     The page can't change them.
   - Once per action: the first rating for a reference is kept; the rest get 409. The record of
     who rated (fb/<hash>) holds no answers, and the answers hold no reference when anonymous.
   - With name: the row has the name, email and reference from the token, written straight away.
   - Anonymous: no name, email or reference, just the action, rating, words and the day. These
     wait in a queue (fbq/…) and go to Airtable together, in a shuffled order, every hour
     (feedback-flush), so the time a row appears doesn't point to the person who just sent a
     form. On a quiet hour with one form and one rating, the team can still guess: that's a limit
     of a small festival, not something code can fix. */
import crypto from 'node:crypto';
import FORMS from '../../site/forms-config.js';
import { hmac, sameSig } from './core.mjs';
import { getJSON, setJSON, remove, listKeys } from './store.mjs';
import { secret } from './passes.mjs';
import { pushFeedback } from './airtable.mjs';
import { todayIST } from './forms.mjs';

export var MAX_TEXT = 1500;
var DAY = 3 * 24 * 3600e3;   /* a token works for 3 days */

/* what the action is called in Airtable */
export function actionName(kind) {
  if (kind === 'tickets') return 'Ticket purchase';
  if (kind === 'stall') return 'Stall fee';
  var f = Object.prototype.hasOwnProperty.call(FORMS.forms, kind) ? FORMS.forms[kind] : null;
  return f ? f.page.title : '';
}

function b64(s) { return Buffer.from(s, 'utf8').toString('base64url'); }
/* a token for one action: { k: kind, r: reference, n: name, e: email, x: expires } */
export function fbToken(kind, ref, name, email, now) {
  var k = secret(); if (!k || !actionName(kind) || !ref) return '';
  var p = b64(JSON.stringify({ k: kind, r: String(ref), n: String(name || '').trim().slice(0, 100), e: String(email || '').trim().toLowerCase().slice(0, 200), x: (now || Date.now()) + DAY }));
  return p + '.' + hmac(k, 'fb|' + p).slice(0, 32);
}
export function readToken(t, now) {
  var k = secret(); t = String(t || '');
  var i = t.indexOf('.'); if (!k || i < 1 || t.length > 1500) return null;
  var p = t.slice(0, i);
  if (!sameSig(hmac(k, 'fb|' + p).slice(0, 32), t.slice(i + 1))) return null;
  var d; try { d = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!d || !actionName(d.k) || !d.r || !(d.x > (now || Date.now()))) return null;
  return d;
}

/* the token for a ticket order, from its summary (buyer: { name, email }) */
export function fbFor(s) { return s && s.ref ? fbToken('tickets', s.ref, s.buyer && s.buyer.name, s.buyer && s.buyer.email) : ''; }

/* body: { t, rating 1–5, text, named } → { status, body } */
export async function giveFeedback(b, now) {
  b = b && typeof b === 'object' ? b : {};
  var d = readToken(b.t, now);
  if (!d) return { status: 403, body: { ok: false, message: 'This feedback link has expired. Thanks anyway!' } };
  var rating = +b.rating;
  if (!(rating >= 1 && rating <= 5 && rating === Math.round(rating))) return { status: 422, body: { ok: false, message: 'Pick a rating from 1 to 5.' } };
  var text = String(b.text == null ? '' : b.text).trim().slice(0, MAX_TEXT);
  var named = b.named === true && !!d.e;
  var mark = 'fb/' + hmac(secret(), 'fbdone|' + d.k + '|' + d.r).slice(0, 32);
  if (await getJSON(mark)) return { status: 409, body: { ok: false, already: true, message: 'You’ve already rated this. Thank you!' } };
  await setJSON(mark, { at: todayIST() });   /* only that it was rated: no answers, no names */
  var row = { action: actionName(d.k), rating: rating, liked: rating >= 4 ? text : '', improve: rating >= 4 ? '' : text, date: todayIST() };
  if (named) {
    Object.assign(row, { named: true, name: d.n, email: d.e, ref: d.r });
    try { await pushFeedback(row); }
    catch (e) { console.error('Feedback row failed: ' + e.message); await setJSON('fbq/' + crypto.randomBytes(8).toString('hex'), row); }   /* the hourly run tries again */
  } else {
    await setJSON('fbq/' + crypto.randomBytes(8).toString('hex'), row);
  }
  return { status: 200, body: { ok: true } };
}

/* the hourly run: everything waiting goes to Airtable, shuffled; what fails waits for the next run */
export async function flushFeedback(more) {
  var keys = await listKeys('fbq/'), sent = 0, failed = 0;
  for (var i = keys.length - 1; i > 0; i--) { var j = crypto.randomInt(i + 1), x = keys[i]; keys[i] = keys[j]; keys[j] = x; }
  for (var n = 0; n < keys.length; n++) {
    if (more && !more()) break;
    var row = await getJSON(keys[n]); if (!row) continue;
    try { await pushFeedback(row); await remove(keys[n]); sent++; }
    catch (e) { console.error('Feedback row failed: ' + e.message); failed++; }
  }
  return { waiting: keys.length, sent: sent, failed: failed };
}
