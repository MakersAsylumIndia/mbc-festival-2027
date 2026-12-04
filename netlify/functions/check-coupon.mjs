/* Checks a coupon code. Codes live in Netlify's environment settings as
   MBC_COUPONS, for example {"SCHOOL33":{"pct":33,"label":"Schools · 33% off"}} */
import { json, findCoupon } from '../lib/core.mjs';

export default async function (req) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var c = findCoupon(b.code);
  return c ? json(200, { ok: true, pct: c.pct, label: c.label }) : json(200, { ok: false, message: 'That code didn\'t work. Check the spelling.' });
}
