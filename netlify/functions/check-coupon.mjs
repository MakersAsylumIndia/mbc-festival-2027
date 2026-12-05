/* Checks a coupon code. Codes live in Netlify's environment settings as
   MBC_COUPONS, for example {"SCHOOL33":{"pct":33,"label":"Schools · 33% off"}} */
import { json, findCoupon } from '../lib/core.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('check-coupon', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var c = findCoupon(b.code);
  return c ? json(200, { ok: true, pct: c.pct, label: c.label }) : json(200, { ok: false, message: 'That code didn\'t work. Check the spelling.' });
}
