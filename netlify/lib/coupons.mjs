/* Coupon codes, from the Airtable table "Coupons": Code, Label, Discount %, Active, Single use,
   and, filled in by the website, Times used and Used on order.
   The team adds a row and ticks Active; the website picks it up within about a minute.
   A copy is kept in Blobs (config/coupons), so codes keep working if Airtable is down.
   Codes never reach the website's pages: the tickets page asks check-coupon.mjs about one
   code at a time, and create-order.mjs prices the order with it.
   A coupon takes its percentage off Resident Passes only, after early bird ends (core.mjs price()).
   One code per order.

   Every paid order that used a code is recorded in Blobs (coupon-use/<CODE>/<order>, by
   finalize() in store.mjs); refreshCoupons() counts them into "Times used" (and, for a
   single-use code, writes the order into "Used on order"). It runs within a minute of
   someone checking a code, and every 10 minutes (reconcile.mjs).
   Shared codes (Single use unticked) work for any number of orders. A single-use code stops
   working once one order with it is paid. Two people paying with the same single-use code at
   the very same moment can both get through (Blobs has no atomic writes); the second order is
   then flagged "Needs check" and the admins get an email. */
import { configured, couponRows, markCouponsUsed } from './airtable.mjs';
import { getJSON, setJSON, takeLock, dropLock, listKeys } from './store.mjs';
import { couponUseKey } from './core.mjs';

var KEY = 'config/coupons', MAX_AGE = 60e3;
var CODE = /^[A-Z0-9_-]{2,40}$/;

export function normalCode(c) { return String(c || '').trim().toUpperCase(); }

/* the paid orders that used a code: [{ key, ref }] (ref read only when asked: it costs a read each) */
async function uses(code, withRefs) {
  var keys = await listKeys(couponUseKey(code, ''));
  if (!withRefs) return keys.map(function (k) { return { key: k }; });
  var out = [];
  for (var i = 0; i < keys.length; i++) { var u = await getJSON(keys[i]); out.push({ key: keys[i], ref: (u && u.ref) || '' }); }
  return out;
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
    var u = await uses(code, r.single && !r.usedOn), usedOn = r.usedOn || (r.single && u[0] ? u[0].ref : '');
    if (u.length !== (r.times || 0) || usedOn !== r.usedOn) mark.push({ rec: r.rec, times: u.length, ref: usedOn !== r.usedOn ? usedOn : '' });
    if (!r.active || !(pct >= 1 && pct <= 100) || codes[code]) continue;
    codes[code] = { pct: pct, label: r.label.slice(0, 60), single: r.single, usedOn: r.single ? usedOn : '' };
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

/* The coupon for a code: { code, pct, label, single, used, on } or null if there's no such code.
   used: for a single-use code, the order it was already used on (then it mustn't be used again).
   on: what it takes money off, kept with the order so a refund splits the discount the same way. */
export async function findCoupon(code) {
  code = normalCode(code);
  if (!CODE.test(code)) return null;
  var c = (await current()).codes[code];
  if (!c) return null;
  var used = c.usedOn || '';
  if (c.single && !used) { var u = await uses(code, true); used = u.length ? (u[0].ref || 'another order') : ''; }
  return { code: code, pct: c.pct, label: c.label || code + ' · ' + c.pct + '% off', single: !!c.single, used: used, on: 'residents' };
}
