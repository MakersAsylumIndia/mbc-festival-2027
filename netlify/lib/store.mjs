/* Where orders are kept: Netlify Blobs, a small private store that comes free with
   the Netlify site (nothing to set up). This is the source of truth for seats, beds
   and "already has a pass"; each paid order is also copied to Airtable for the team.
   Keys:
     pending/<razorpay order id>  the order as priced, waiting for payment
     paid/<razorpay order id>     the order once Razorpay confirms payment
     ref/<MBC-XXXXX>              points a reference to its Razorpay order id
     contact/<e:email | p:digits> which order a pass holder's email/phone is on
     sold                         beds, meals and Studio Experiment seats paid for */
import { TICKETS, summary, emailKey, phoneKey } from './core.mjs';
import { configured, pushOrder } from './airtable.mjs';
import { assignPasses, savePasses } from './passes.mjs';

/* Test mode and Live mode keep separate stores, so test purchases never use up real
   seats or beds, and never lock a real person's email or phone. Switching Netlify to
   rzp_live_ keys starts on a clean store; switching back finds the test data again. */
export function storeName() {
  return String(process.env.RAZORPAY_KEY_ID || '').indexOf('rzp_live_') === 0 ? 'mbc-live' : 'mbc-orders';
}
async function S() {
  if (globalThis.__MBC_STORE) return globalThis.__MBC_STORE;   /* used by the local tests */
  var m = await import('@netlify/blobs');
  return m.getStore({ name: storeName(), consistency: 'strong' });
}
export async function getJSON(key) { var s = await S(); return s.get(key, { type: 'json' }); }
export async function setJSON(key, v) { var s = await S(); return s.setJSON(key, v); }
export async function remove(key) { var s = await S(); return s.delete(key); }

export async function sold() {
  return (await getJSON('sold')) || { residents: 0, beds: 0, meals: 0, sat: 0, sun: 0, both: 0, exp: TICKETS.experiments.map(function () { return 0; }) };
}

/* Copy a paid order to Airtable once. If Airtable is down or not set up, the order is
   still paid and kept here; the next finalize() for it (e.g. Razorpay's webhook) tries again. */
async function toAirtable(orderId, rec) {
  if (rec.airtable && rec.airtable.done) return;
  if (!configured()) return;
  try {
    var id = await pushOrder(rec);
    rec.airtable = { done: true, id: id, at: new Date().toISOString() };
  } catch (e) {
    console.error('Airtable sync failed for ' + rec.ref + ': ' + e.message);
    rec.airtable = { done: false, error: String(e.message).slice(0, 300), at: new Date().toISOString() };
  }
  await setJSON('paid/' + orderId, rec);
}

/* Only one finalize() per order at a time. The browser and Razorpay's webhook often
   arrive together; without this both would hand out passes and count the beds twice.
   Blobs has no "create only if new", so: write our token, wait a moment, read it back.
   Whoever's token survived goes ahead. A lock older than a minute is from a call that
   died half way, and is taken over (every step below is safe to repeat). */
var LOCK_AGE = 60e3;
function pause(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
async function takeLock(orderId) {
  var key = 'lock/' + orderId, me = Math.random().toString(36).slice(2) + Date.now().toString(36);
  var cur = await getJSON(key);
  if (cur && Date.now() - cur.at < LOCK_AGE) return null;
  await setJSON(key, { me: me, at: Date.now() });
  await pause(globalThis.__MBC_LOCK_WAIT != null ? globalThis.__MBC_LOCK_WAIT : 500);
  cur = await getJSON(key);
  return cur && cur.me === me ? key : null;
}

/* Paid for more than was left. Can happen when two people pay for the last bed at the
   same moment. The order is still paid; Airtable shows it as "Needs check" so the team
   can sort it out or refund. */
function problems(rec, s) {
  var out = [], u = rec.use, bedCap = TICKETS.addons[1].bedsLeft;
  if ((u.beds || 0) && (s.beds || 0) + u.beds > bedCap) out.push('Founder beds oversold: ' + ((s.beds || 0) + u.beds) + ' of ' + bedCap + '.');
  TICKETS.experiments.forEach(function (e, i) {
    var n = (u.exp || [])[i] || 0, had = (s.exp || [])[i] || 0;
    if (n && had + n > e.cap) out.push(e.name + ' · ' + e.theme + ' oversold: ' + (had + n) + ' of ' + e.cap + '.');
  });
  return out;
}

/* Mark an order paid. Safe to call twice or at the same moment (the browser and
   Razorpay's webhook both call it), and safe to call again after a crash half way. */
export async function finalize(orderId, paymentId, via) {
  var done = await getJSON('paid/' + orderId);
  if (done && done.complete !== false) { await toAirtable(orderId, done); return { ok: true, record: done, summary: summary(done) }; }
  var rec = done || await getJSON('pending/' + orderId);
  if (!rec) return { ok: false, message: 'We couldn\'t find this order.' };

  var lock = await takeLock(orderId);
  if (!lock) return { ok: true, busy: true, record: rec, summary: summary(rec) };   /* the other call is finishing it */
  try {
    done = await getJSON('paid/' + orderId);
    if (done && done.complete !== false) { await toAirtable(orderId, done); return { ok: true, record: done, summary: summary(done) }; }
    rec = done || await getJSON('pending/' + orderId);
    if (!rec) return { ok: false, message: 'We couldn\'t find this order.' };

    if (!done) {
      rec.status = 'paid'; rec.paymentId = paymentId; rec.paidAt = new Date().toISOString(); rec.confirmedBy = via;
      rec.complete = false;
      assignPasses(rec);               /* a pass ID (for the QR code) per resident, child and day pass */
      await setJSON('paid/' + orderId, rec);
    }
    await savePasses(orderId, rec);    /* only adds what isn't there yet */

    if (!rec.counted) {
      var s = await sold(), u = rec.use;
      rec.flags = (rec.flags || []).concat(problems(rec, s));
      ['residents', 'beds', 'meals', 'sat', 'sun', 'both'].forEach(function (k) { s[k] = (s[k] || 0) + (u[k] || 0); });
      s.exp = TICKETS.experiments.map(function (e, i) { return ((s.exp || [])[i] || 0) + (u.exp[i] || 0); });
      await setJSON('sold', s);
      rec.counted = true;
      await setJSON('paid/' + orderId, rec);
    }

    if (!rec.contactsSet) {
      var holders = rec.residents.concat(rec.dayPasses);
      for (var i = 0; i < holders.length; i++) {
        var keys = [emailKey(holders[i].email), phoneKey(holders[i].phone)];
        for (var j = 0; j < keys.length; j++) {
          if (!keys[j]) continue;
          var had = await getJSON('contact/' + keys[j]);
          if (had && had.ref !== rec.ref) { rec.flags = (rec.flags || []).concat(holders[i].name + ' already has a pass on ' + had.ref + '.'); continue; }
          await setJSON('contact/' + keys[j], { ref: rec.ref });
        }
      }
      rec.contactsSet = true;
    }
    if (rec.flags && rec.flags.length) console.error('Order ' + rec.ref + ' needs a check: ' + rec.flags.join(' '));

    rec.complete = true;
    await setJSON('paid/' + orderId, rec);
    await remove('pending/' + orderId);
    await toAirtable(orderId, rec);
    return { ok: true, record: rec, summary: summary(rec) };
  } finally {
    await remove(lock);
  }
}
