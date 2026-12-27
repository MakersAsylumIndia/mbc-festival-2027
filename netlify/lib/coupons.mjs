/* Coupon codes, from the Airtable table "Coupons": Code, Label, Discount %, Active, Use limit,
   and, filled in by the website, Times used and Used on orders.
   The team adds a row and ticks Active; the website picks it up within about a minute.
   A copy is kept in Blobs (config/coupons), so codes keep working if Airtable is down.
   Codes never reach the website's pages: the tickets page asks check-coupon.mjs about one
   code at a time, and create-order.mjs prices the order with it.
   A coupon takes its percentage off Resident Passes only, after early bird ends (core.mjs price()).
   One code per order.

   Every paid order that used a code is recorded in Blobs (coupon-use/<CODE>/<order>, by
   finalize() in store.mjs) with how many people it covered: one per Resident Pass.
   refreshCoupons() adds the people up into "Times used" (and, for a code with a Use limit,
   lists the orders in "Used on orders"). It runs within a minute of
   someone checking a code, and every 10 minutes (reconcile.mjs).
   Use limit empty: any number of people. Use limit N: the code covers N people in all, on one
   order or several (1 = one person). create-order.mjs turns down an order with more Resident
   Passes than the code has left. People cancelled later still count. Two people paying with the code for its last use at
   the very same moment can both get through (Blobs has no atomic writes); the extra order is
   then flagged "Needs check" and the admins get an email. */
import { configured, couponRows, markCouponsUsed } from './airtable.mjs';
import { getJSON, setJSON, takeLock, dropLock, listKeys, peopleUsed } from './store.mjs';
import { couponUseKey } from './core.mjs';

var KEY = 'config/coupons', MAX_AGE = 60e3;
var CODE = /^[A-Z0-9_-]{2,40}$/;

export function normalCode(c) { return String(c || '').trim().toUpperCase(); }

/* the order references that used a code, oldest first (a read each, so only when the count changed) */
async function useRefs(code) {
  var keys = await listKeys(couponUseKey(code, '')), out = [];
  for (var i = 0; i < keys.length; i++) { var u = await getJSON(keys[i]); if (u && u.ref) out.push(u); }
  return out.sort(function (a, b) { return (a.at || 0) - (b.at || 0); }).map(function (u) { return u.ref; }).join(', ');
}

/* builds the copy from Airtable: active rows with a valid code and 1-100% off.
   If two active rows have the same code, the older one wins. Brings "Times used" and
   "Used on order" up to date. Throws if Airtable can't be read. */
export async function refreshCoupons() {
  var codes = {}, mark = [];
  var rows = await couponRows();
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], code = normalCode(r.code), pct = Math.round(r.pct);
    if (!CODE.test(code)) continue;
    var n = await peopleUsed(code), refs = null;
    if (r.limit && (n !== (r.times || 0) || (n && !r.usedOn))) refs = await useRefs(code);
    if (n !== (r.times || 0) || (refs != null && refs !== r.usedOn)) mark.push({ rec: r.rec, times: n, refs: refs != null && refs !== r.usedOn ? refs : null });
    if (!r.active || !(pct >= 1 && pct <= 100) || codes[code]) continue;
    codes[code] = { pct: pct, label: r.label.slice(0, 60), limit: r.limit || 0 };
  }
  var c = { at: Date.now(), codes: codes };
  await setJSON(KEY, c);
  try { await markCouponsUsed(mark); } catch (e) { console.error('Coupons: couldn\'t update "Times used": ' + e.message); }
  return c;
}

/* the saved copy, refreshed first if it's older than a minute (one refresh at a time) */
async function current() {
  var c = await getJSON(KEY);
  if (configured() && (!c || Date.now() - c.at > MAX_AGE)) {
    var lock = await takeLock('lock/coupons', 30e3, 50);
    if (lock) {
      try { c = await refreshCoupons(); }
      catch (e) { console.error('Coupons refresh failed: ' + e.message); }
      finally { await dropLock(lock); }
    }
  }
  return c || { codes: {} };
}

/* The coupon for a code: { code, pct, label, limit, left, used, on } or null if there's no such code.
   limit: how many people it can cover (0: no limit). left: how many more (null: no limit).
   used: true once none are left.
   on: what it takes money off, kept with the order so a refund splits the discount the same way. */
export async function findCoupon(code) {
  code = normalCode(code);
  if (!CODE.test(code)) return null;
  var c = (await current()).codes[code];
  if (!c) return null;
  var limit = c.limit || (c.single ? 1 : 0);   /* single: a copy saved before Use limit */
  var left = limit ? Math.max(0, limit - await peopleUsed(code)) : null;
  return { code: code, pct: c.pct, label: c.label || code + ' · ' + c.pct + '% off', limit: limit, left: left, used: left === 0, on: 'residents' };
}
