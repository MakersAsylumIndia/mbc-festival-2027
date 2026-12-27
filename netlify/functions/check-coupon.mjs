/* Checks a coupon code for the tickets page. Codes live in the Airtable table "Coupons"
   (lib/coupons.mjs). A coupon takes money off Resident Passes only, once early bird ends. */
import { json, earlyBird, TICKETS } from '../lib/core.mjs';
import { findCoupon } from '../lib/coupons.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('check-coupon', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var c = await findCoupon(b.code);
  if (!c) return json(200, { ok: false, message: 'That code didn\'t work. Check the spelling.' });
  if (c.used) return json(200, { ok: false, message: c.limit > 1 ? 'That code has been used as many times as it can be.' : 'That code has already been used.' });
  if (earlyBird()) {
    var end = new Date(TICKETS.earlyBirdEnds).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    return json(200, { ok: false, message: 'Coupons work once early bird pricing ends on ' + end + '. Until then, the early bird price is the best price.' });
  }
  return json(200, { ok: true, pct: c.pct, label: c.label, left: c.left, on: 'residents' });
}
