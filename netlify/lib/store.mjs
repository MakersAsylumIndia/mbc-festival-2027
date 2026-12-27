/* Where orders are kept: Netlify Blobs, a small private store that comes free with
   the Netlify site (nothing to set up). This is the source of truth for seats, beds
   and "already has a pass"; each paid order is also copied to Airtable for the team.
   Keys:
     pending/<razorpay order id>  the order as priced, waiting for payment
     paid/<razorpay order id>     the order once Razorpay confirms payment
     ref/<MBC-XXXXX>              points a reference to its Razorpay order id
     contact/<e:email | p:digits> which order a pass holder's email/phone is on
     count/<order id>/<what>      what one paid order uses up (beds, meals, seats, day
                                  passes), written in the key name itself. Beds and seats
                                  sold = all of these added up. One key per order, never
                                  shared, so two payments at once can't overwrite each
                                  other's count, and a cancelled order just deletes its key.
     sold                         the old single running total (before count/ keys);
                                  read as a starting point, never written any more
     watch/<ms>/<order id>        an order waiting for payment, checked by reconcile.mjs
     todo/<order id>              a paid order not yet fully done (passes, Airtable)
     alert/<ms>-<id>              an email to the admins, sent by reconcile.mjs
     lock/<order id>              one finalize() or cancellation at a time
     config/residencies           the Studio Experiments, copied from Airtable "Live residencies" (catalog.mjs)
     img/<attachment id>          a residency photo, copied from Airtable so the website can show it
   A paid order can also lose some of its people (voidPasses): each one gets
   cancelled: <date> on the order, and the order's count key is rewritten without them. */
import { TICKETS, summary, emailKey, phoneKey, overCaps, addUse, zeroUse, expSlots, paysFor, feeOnTop, couponUseKey } from './core.mjs';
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
export async function getBytes(key) { var s = await S(); return s.get(key, { type: 'arrayBuffer' }); }
export async function setBytes(key, v) { var s = await S(); return s.set(key, v); }

/* ---------- the Studio Experiments, as last copied from Airtable ----------
   Read again at most once a minute per running copy of a function, or straight away when
   an order mentions a residency number this copy hasn't heard of yet. Until the first copy
   from Airtable exists, the list in site/tickets-config.js is used. */
var residenciesSeen = 0;
export async function loadResidencies(need) {
  if (Date.now() - residenciesSeen < 60e3 && !(need > TICKETS.experiments.length)) return;
  residenciesSeen = Date.now();
  var c = await getJSON('config/residencies');
  if (c && Array.isArray(c.list)) useResidencies(c.list);
}
export function useResidencies(list) {
  TICKETS.experiments.length = 0;
  list.forEach(function (e) { TICKETS.experiments.push({ n: e.n, name: e.name, theme: e.theme || '', cap: +e.cap || 0, cap2: +e.cap2 || 0, live: e.live !== false, rec: e.rec || null, slot: e.slot || '', teens: !!e.teens, apps: e.apps || [] }); });
}
export function forgetResidencies() { residenciesSeen = 0; }
function maxExp(rec) { return Math.max.apply(null, [0].concat((rec.residents || []).map(function (r) { return Math.max(+r.experiment || 0, +r.experiment2 || 0); }))); }

export async function listKeys(prefix) { var s = await S(); var r = await s.list({ prefix: prefix }); return (r.blobs || []).map(function (b) { return b.key; }); }

/* ---------- what's sold: the old total plus one count key per paid order ---------- */
function useCode(u) {
  return ['r' + (u.residents || 0), 'b' + (u.beds || 0), 'm' + (u.meals || 0), 's' + (u.sat || 0), 'u' + (u.sun || 0), 'o' + (u.both || 0),
    'x' + Array.apply(null, Array(expSlots(u.exp))).map(function (e, i) { return (u.exp || [])[i] || 0; }).join('-')].concat(
    /* y: the afternoon seats among x (trailing zeros left off; "y" alone = none), only when the order
       has Studio Experiment seats. A use worked out before y existed (no exp2) keeps its old key, so
       an order is never counted twice; reconcile.mjs rewrites those keys (afternoonCounts). */
    Array.isArray(u.exp2) && (u.exp || []).some(function (v) { return +v > 0; }) ? ['y' + u.exp2.map(function (v) { return +v || 0; }).join('-').replace(/(^|-)(0-)*0$/, '')] : []).join('.');
}
function readCode(code) {
  var u = zeroUse(), names = { r: 'residents', b: 'beds', m: 'meals', s: 'sat', u: 'sun', o: 'both' };
  String(code).split('.').forEach(function (part) {
    var k = part[0], v = part.slice(1);
    if (k === 'x') u.exp = v.split('-').map(function (n) { return +n || 0; });
    else if (k === 'y') u.exp2 = v ? v.split('-').map(function (n) { return +n || 0; }) : [];
    else if (names[k]) u[names[k]] = +v || 0;
  });
  return u;
}
export function countKey(orderId, use) { return 'count/' + orderId + '/' + useCode(use); }
export async function sold() {
  await loadResidencies();
  var s = addUse(zeroUse(), (await getJSON('sold')) || {});
  (await listKeys('count/')).forEach(function (k) { addUse(s, readCode(k.split('/')[2] || '')); });
  return s;
}

/* Copy a paid order to Airtable. If Airtable is down or not set up, the order is still
   paid and kept here; reconcile.mjs (every 10 minutes) and Razorpay's webhook try again. */
async function toAirtable(orderId, rec) {
  if (rec.airtable && rec.airtable.done) return;
  if (!configured()) return;
  try {
    await loadResidencies(maxExp(rec));
    var id = await pushOrder(rec);
    rec.airtable = { done: true, id: id, at: new Date().toISOString() };
  } catch (e) {
    console.error('Airtable sync failed for ' + rec.ref + ': ' + e.message);
    rec.airtable = { done: false, error: String(e.message).slice(0, 120), at: new Date().toISOString() };
  }
  await setJSON('paid/' + orderId, rec);
}

/* ---------- locks ----------
   Blobs has no "create only if new", so: write our token, wait a moment, read it back.
   Whoever's token survived goes ahead. This makes two calls at the same moment very
   unlikely to both go ahead, but can't rule it out completely (that would need a
   database with atomic writes); everything that matters is also safe to run twice.
   A lock older than `age` is from a call that died half way, and is taken over. */
function pause(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
export async function takeLock(key, age, wait) {
  var me = Math.random().toString(36).slice(2) + Date.now().toString(36);
  var cur = await getJSON(key);
  if (cur && Date.now() - cur.at < age) return null;
  await setJSON(key, { me: me, at: Date.now() });
  await pause(globalThis.__MBC_LOCK_WAIT != null ? globalThis.__MBC_LOCK_WAIT : (wait || 500));
  cur = await getJSON(key);
  return cur && cur.me === me ? { key: key, me: me } : null;
}
/* only remove the lock if it's still ours (a slow call mustn't remove someone else's) */
export async function dropLock(l) {
  if (!l) return;
  var cur = await getJSON(l.key);
  if (cur && cur.me === l.me) await remove(l.key);
}
var LOCK_AGE = 30e3;

/* ---------- emails to the admins (sent by reconcile.mjs, so paying stays fast) ---------- */
export async function queueAlert(subject, text) {
  await setJSON('alert/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8), { subject: subject, text: text, at: new Date().toISOString() });
}
function addFlags(rec, list) {
  rec.flags = rec.flags || [];
  list.forEach(function (f) { if (rec.flags.indexOf(f) < 0) rec.flags.push(f); });
}

/* how many people a code has covered on paid orders (skip: an order to leave out). A use saved
   without a number of people counts as one. */
export async function peopleUsed(code, skip) {
  var keys = (await listKeys(couponUseKey(code, ''))).filter(function (k) { return !skip || k !== couponUseKey(code, skip); });
  var uses = await Promise.all(keys.map(function (k) { return getJSON(k); }));
  return uses.reduce(function (n, u) { return n + (u && u.people >= 1 ? Math.floor(u.people) : 1); }, 0);
}

/* Mark an order paid. Safe to call twice or at the same moment (the browser and
   Razorpay's webhook both call it), and safe to call again after a crash half way.
   pay: what Razorpay says was paid ({ amount in paise, currency }), checked against the order. */
export async function finalize(orderId, paymentId, via, pay) {
  await loadResidencies();
  var done = await getJSON('paid/' + orderId);
  if (done && done.complete !== false) { await toAirtable(orderId, done); return { ok: true, record: done, summary: summary(done) }; }
  var rec = done || await getJSON('pending/' + orderId);
  if (!rec) return { ok: false, message: 'We couldn\'t find this order.' };

  var lock = await takeLock('lock/' + orderId, LOCK_AGE);
  if (!lock) return { ok: true, busy: true, record: rec, summary: summary(rec) };   /* another call is finishing it */
  try {
    done = await getJSON('paid/' + orderId);
    if (done && done.complete !== false) { await toAirtable(orderId, done); return { ok: true, record: done, summary: summary(done) }; }
    rec = done || await getJSON('pending/' + orderId);
    if (!rec) return { ok: false, message: 'We couldn\'t find this order.' };
    await loadResidencies(maxExp(rec));   /* names for passes and Airtable */

    if (!done) {
      rec.status = 'paid'; rec.paymentId = paymentId; rec.paidAt = new Date().toISOString(); rec.confirmedBy = via;
      rec.complete = false;
      /* the amount Razorpay collected must be this order's total, in rupees (plus Razorpay's
         convenience fee, if the buyer paid it on top) */
      if (pay && pay.amount != null && rec.total > 0 && paysFor(pay, rec.total) && feeOnTop(pay, rec.total)) rec.convenienceFee = feeOnTop(pay, rec.total);
      if (pay && pay.amount != null && rec.total > 0 && !paysFor(pay, rec.total)) {
        addFlags(rec, ['Razorpay collected ' + (pay.currency || 'INR') + ' ' + (+pay.amount / 100) + ', but the order total is ₹' + rec.total + '.']);
      }
      assignPasses(rec, orderId);      /* a pass ID (for the QR code) per resident, child and day pass; the same IDs every time */
      await setJSON('paid/' + orderId, rec);
      await setJSON('todo/' + orderId, { since: Date.now() });
    }
    addFlags(rec, await savePasses(orderId, rec));    /* only adds what isn't there yet */

    if (!rec.counted) {
      await setJSON(countKey(orderId, rec.use), { ref: rec.ref });   /* the same key every time: never counted twice */
      /* everything sold, this order included: over the limit means two people paid for the
         last places at the same moment. Each of them sees the other, so at least one is flagged. */
      addFlags(rec, overCaps(await sold(), rec.use));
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
          if (had && had.ref !== rec.ref) { addFlags(rec, [holders[i].name + ' already has a pass on ' + had.ref + '.']); continue; }
          await setJSON('contact/' + keys[j], { ref: rec.ref });
        }
      }
      rec.contactsSet = true;
    }
    /* a coupon: record the use (counted into "Times used" in Airtable, lib/coupons.mjs).
       The Use limit counts people (one per Resident Pass). Over it here means several orders
       were paid with the code at the same moment. (single: orders from before Use limit.) */
    if (rec.coupon && rec.coupon.code && !rec.couponCounted) {
      var limit = rec.coupon.limit || (rec.coupon.single ? 1 : 0);
      var covers = Math.max(1, (rec.residents || []).length);
      if (limit) {
        var before = await peopleUsed(rec.coupon.code, orderId);
        if (before + covers > limit) addFlags(rec, ['Coupon ' + rec.coupon.code + ' can cover ' + limit + (limit > 1 ? ' people' : ' person') + ', and this order brings it to ' + (before + covers) + '.']);
      }
      await setJSON(couponUseKey(rec.coupon.code, orderId), { ref: rec.ref, at: Date.now(), people: covers });
      rec.couponCounted = true;
    }
    if (rec.flags && rec.flags.length && !rec.alerted) {
      console.error('Order ' + rec.ref + ' needs a check (' + rec.flags.length + ' issue' + (rec.flags.length > 1 ? 's' : '') + ').');
      await queueAlert('MBC order ' + rec.ref + ' needs a check', 'Order ' + rec.ref + ' was paid, but:\n- ' + rec.flags.join('\n- ') + '\n\nIt shows as "Needs check" in Airtable. Sort it out with the buyer, or cancel and refund it on the Orders page (orders.html).');
      rec.alerted = true;
    }

    rec.complete = true;
    await setJSON('paid/' + orderId, rec);
    await remove('pending/' + orderId);
    await toAirtable(orderId, rec);
    if (!configured() || (rec.airtable && rec.airtable.done)) await remove('todo/' + orderId);
    return { ok: true, record: rec, summary: summary(rec) };
  } finally {
    await dropLock(lock);
  }
}

/* ---------- cancelling an order (refunded by the team or in Razorpay) ----------
   Every pass on it stops working, its beds and seats go back on sale, and its emails
   and phones can be used for a new booking. info: { reason, by, refund } */
export function passIds(rec) {
  return rec.residents.concat(rec.children, rec.dayPasses).map(function (x) { return x.pass; }).filter(Boolean);
}
export async function voidOrder(orderId, info) {
  var lock = await takeLock('lock/' + orderId, LOCK_AGE);
  if (!lock) return { ok: false, busy: true, message: 'This order is being updated. Try again in a minute.' };
  try {
    var rec = await getJSON('paid/' + orderId);
    if (!rec) return { ok: false, message: 'No paid order found.' };
    if (rec.status === 'cancelled') {
      if (info.refund && !rec.cancelled.refund) { rec.cancelled.refund = info.refund; await setJSON('paid/' + orderId, rec); }
      return { ok: true, already: true, record: rec };
    }
    var at = new Date().toISOString();
    rec.status = 'cancelled';
    rec.cancelled = Object.assign({ at: at }, info);
    var ids = passIds(rec);
    for (var i = 0; i < ids.length; i++) {
      var p = await getJSON('pass/' + ids[i]);
      if (p && !p.void) { p.void = { at: at, reason: info.reason }; await setJSON('pass/' + ids[i], p); }
      await remove('unclaimed/' + ids[i]); await remove('nopick/' + ids[i]);
    }
    var counts = await listKeys('count/' + orderId + '/');
    for (var c = 0; c < counts.length; c++) await remove(counts[c]);
    var holders = rec.residents.concat(rec.dayPasses);
    for (var h = 0; h < holders.length; h++) {
      var ks = [emailKey(holders[h].email), phoneKey(holders[h].phone)];
      for (var j = 0; j < ks.length; j++) {
        if (!ks[j]) continue;
        var had = await getJSON('contact/' + ks[j]);
        if (had && had.ref === rec.ref) await remove('contact/' + ks[j]);
      }
    }
    rec.airtable = Object.assign({}, rec.airtable, { done: false });
    await setJSON('paid/' + orderId, rec);
    await setJSON('todo/' + orderId, { since: Date.now() });
    await toAirtable(orderId, rec);
    if (!configured() || rec.airtable.done) await remove('todo/' + orderId);
    var r = info.refund;
    await queueAlert('MBC order ' + rec.ref + ' cancelled', 'Order ' + rec.ref + ' (' + rec.buyer.name + ') was cancelled: ' + info.reason + '.' +
      (r ? '\nRefund: ₹' + r.amount + (r.id ? ' (' + r.id + ')' : '') + '.' : '') + '\nIts ' + ids.length + ' pass' + (ids.length === 1 ? '' : 'es') + ' no longer work at the venue, and its beds and seats are back on sale.' + (info.by ? '\nBy: ' + info.by : ''));
    return { ok: true, record: rec };
  } finally {
    await dropLock(lock);
  }
}

/* what an order uses up, leaving out the people who were cancelled */
export function useOf(rec) {
  function live(x) { return !x.cancelled; }
  var res = rec.residents.filter(live), all = res.concat(rec.children.filter(live)), dps = rec.dayPasses.filter(live);
  function n(list, f) { return list.filter(f).length; }
  return { residents: res.length, beds: n(all, function (x) { return x.stay; }), meals: n(all, function (x) { return x.meal; }),
    exp: Array.apply(null, Array(Math.max(expSlots(), maxExp(rec)))).map(function (e, i) { return n(res, function (x) { return x.experiment === i + 1; }) + n(res, function (x) { return x.experiment2 === i + 1; }); }),
    exp2: Array.apply(null, Array(Math.max(expSlots(), maxExp(rec)))).map(function (e, i) { return n(res, function (x) { return x.experiment2 === i + 1; }); }),
    sat: n(dps, function (d) { return d.day === 'sat'; }), sun: n(dps, function (d) { return d.day === 'sun'; }), both: n(dps, function (d) { return d.day === 'both'; }) };
}
/* rewrite an order's count key after its people changed (one key per order) */
export async function recount(orderId, rec) {
  await loadResidencies(maxExp(rec));
  rec.use = useOf(rec);
  var olds = await listKeys('count/' + orderId + '/'), next = countKey(orderId, rec.use);
  if (rec.status !== 'cancelled' && rec.counted) await setJSON(next, { ref: rec.ref });
  for (var i = 0; i < olds.length; i++) if (olds[i] !== next) await remove(olds[i]);
}

/* reconcile.mjs: count keys from before afternoon seats were counted (no y in the key) are
   rewritten from their order, so a residency that runs in both slots knows which group each
   seat is in. Only keys with Studio Experiment seats; skips an order that's being updated. */
export async function afternoonCounts(until) {
  var done = 0, keys = (await listKeys('count/')).filter(function (k) {
    var parts = String(k.split('/')[2] || '').split('.'), x = parts.filter(function (p) { return p[0] === 'x'; })[0] || '';
    return !parts.some(function (p) { return p[0] === 'y'; }) && /[1-9]/.test(x);
  });
  for (var i = 0; i < keys.length && until(); i++) {
    var orderId = keys[i].split('/')[1], lock = await takeLock('lock/' + orderId, LOCK_AGE);
    if (!lock) continue;
    try { var rec = await getJSON('paid/' + orderId); if (rec) { await recount(orderId, rec); await setJSON('paid/' + orderId, rec); done++; } }
    finally { await dropLock(lock); }
  }
  return done;
}

/* ---------- cancelling some of the people on an order ----------
   Their passes stop working, their beds and seats go back on sale, their email and phone
   can be booked again. The rest of the order keeps working. info: { reason, by, refund } */
export async function voidPasses(orderId, ids, info) {
  var lock = await takeLock('lock/' + orderId, LOCK_AGE);
  if (!lock) return { ok: false, busy: true, message: 'This order is being updated. Try again in a minute.' };
  try {
    var rec = await getJSON('paid/' + orderId);
    if (!rec) return { ok: false, message: 'No paid order found.' };
    if (rec.status === 'cancelled') return { ok: false, message: 'This order is already cancelled.' };
    var at = new Date().toISOString();
    var pick = rec.residents.concat(rec.children, rec.dayPasses).filter(function (x) { return x.pass && ids.indexOf(x.pass) >= 0 && !x.cancelled; });
    if (!pick.length) return { ok: false, message: 'Those passes are already cancelled.' };
    pick.forEach(function (x) { x.cancelled = at; });
    rec.partly = true;
    rec.partCancels = (rec.partCancels || []).concat([{ at: at, passes: pick.map(function (x) { return x.pass; }), names: pick.map(function (x) { return x.name; }),
      reason: info.reason, by: info.by || '', refund: info.refund || null }]);
    await recount(orderId, rec);
    await setJSON('paid/' + orderId, rec);
    for (var i = 0; i < pick.length; i++) {
      var p = await getJSON('pass/' + pick[i].pass);
      if (p && !p.void) { p.void = { at: at, reason: info.reason }; await setJSON('pass/' + p.id, p); }
      await remove('unclaimed/' + pick[i].pass); await remove('nopick/' + pick[i].pass);
      var ks = [emailKey(pick[i].email), phoneKey(pick[i].phone)];
      for (var j = 0; j < ks.length; j++) {
        if (!ks[j]) continue;
        var had = await getJSON('contact/' + ks[j]);
        if (had && had.ref === rec.ref) await remove('contact/' + ks[j]);
      }
    }
    rec.airtable = Object.assign({}, rec.airtable, { done: false });
    await setJSON('paid/' + orderId, rec);
    await setJSON('todo/' + orderId, { since: Date.now() });
    await toAirtable(orderId, rec);
    if (!configured() || rec.airtable.done) await remove('todo/' + orderId);
    var r = info.refund, names = pick.map(function (x) { return x.name; }).join(', ');
    await queueAlert('MBC order ' + rec.ref + ': ' + pick.length + ' pass' + (pick.length === 1 ? '' : 'es') + ' cancelled',
      'On order ' + rec.ref + ' (' + rec.buyer.name + '), these were cancelled: ' + names + '. Reason: ' + info.reason + '.' +
      (r ? '\nRefund: ₹' + r.amount + (r.id ? ' (' + r.id + ')' : '') + '.' : '') + '\nTheir passes no longer work at the venue, and their beds and seats are back on sale. The rest of the order still works.' + (info.by ? '\nBy: ' + info.by : ''));
    return { ok: true, record: rec, cancelled: pick.length };
  } finally {
    await dropLock(lock);
  }
}

/* look an order up by its reference (MBC-XXXXX) */
export async function orderByRef(ref) {
  ref = String(ref || '').trim().toUpperCase();
  if (!/^MBC-[A-Z0-9]{5}$/.test(ref)) return null;
  var r = await getJSON('ref/' + ref);
  if (!r) return null;
  var rec = await getJSON('paid/' + r.orderId);
  return rec ? { orderId: r.orderId, rec: rec } : null;
}
