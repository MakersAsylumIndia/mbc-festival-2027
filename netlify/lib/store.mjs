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

/* Mark an order paid. Safe to call twice (the browser and Razorpay's webhook both call it). */
export async function finalize(orderId, paymentId, via) {
  var done = await getJSON('paid/' + orderId);
  if (done) { await toAirtable(orderId, done); return { ok: true, record: done, summary: summary(done) }; }
  var rec = await getJSON('pending/' + orderId);
  if (!rec) return { ok: false, message: 'We couldn\'t find this order.' };
  rec.status = 'paid'; rec.paymentId = paymentId; rec.paidAt = new Date().toISOString(); rec.confirmedBy = via;
  assignPasses(rec);                 /* a pass ID (for the QR code) per resident, child and day pass */
  await setJSON('paid/' + orderId, rec);
  await savePasses(orderId, rec);

  var s = await sold(), u = rec.use;
  ['residents', 'beds', 'meals', 'sat', 'sun', 'both'].forEach(function (k) { s[k] = (s[k] || 0) + (u[k] || 0); });
  s.exp = TICKETS.experiments.map(function (e, i) { return ((s.exp || [])[i] || 0) + (u.exp[i] || 0); });
  await setJSON('sold', s);

  var holders = rec.residents.concat(rec.dayPasses);
  for (var i = 0; i < holders.length; i++) {
    var keys = [emailKey(holders[i].email), phoneKey(holders[i].phone)];
    for (var j = 0; j < keys.length; j++) if (keys[j]) await setJSON('contact/' + keys[j], { ref: rec.ref });
  }
  await remove('pending/' + orderId);
  await toAirtable(orderId, rec);
  return { ok: true, record: rec, summary: summary(rec) };
}
