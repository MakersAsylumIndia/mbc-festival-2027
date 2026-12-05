/* Team app: mark a pass as used at a checkpoint for a day (breakfast claimed,
   attended the evening activity, came in to The Festival). Once per pass per
   checkpoint per day. A meal without a meal pass needs { paid: 'cash' | 'upi' }:
   the team member confirms the person paid the walk-in price on the spot.
   Founder beds: check-in and check-out once each in the whole event.
   Body: { id, point, day, exp?, paid? } */
import crypto from 'node:crypto';
import { json } from '../lib/core.mjs';
import { readSession, normId } from '../lib/passes.mjs';
import { getJSON, setJSON } from '../lib/store.mjs';
import { check } from '../lib/checkin.mjs';
import { pushCheckin } from '../lib/airtable.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team) return json(403, { ok: false, message: 'This email isn\'t on the MBC team list.' });
  var lim = await limited('team', req, null, s.email); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var r = await check(normId(b.id), String(b.point || ''), String(b.day || ''), b.exp);
  if (r.error) return json(r.notFound ? 404 : 422, { ok: false, message: r.error });
  if (!r.valid) return json(422, Object.assign({ ok: false, message: r.reason }, r.cancelled ? { cancelled: true } : {}));
  if (r.used) return json(409, Object.assign({ ok: false, message: 'Already marked.' }, r));
  var paid = null;
  if (!r.covered) {
    if (b.paid !== 'cash' && b.paid !== 'upi') return json(402, { ok: false, message: 'No meal pass. Take ₹' + r.price + ' first, then mark it paid.' });
    paid = { amount: r.price, method: b.paid };
  }
  var use = { at: new Date().toISOString(), by: s.email, paid: paid, day: r.day, n: crypto.randomBytes(6).toString('base64url') };
  if (r.practice) use.practice = true;
  var key = r.key;
  if (await getJSON(key)) return json(409, Object.assign({ ok: false, message: 'Already marked.' }, r));   /* someone else just did */
  await setJSON(key, use);
  /* Two scanners marking the same pass at the same moment: wait a beat, read it back, and
     only the one whose mark stayed carries on. The other is told it's already marked. */
  await new Promise(function (ok) { setTimeout(ok, globalThis.__MBC_LOCK_WAIT != null ? globalThis.__MBC_LOCK_WAIT : 300); });
  var now = await getJSON(key);
  if (!now || now.n !== use.n) return json(409, Object.assign({ ok: false, message: 'Already marked (by another scanner, just now).' }, r, { used: now }));
  try { await pushCheckin(Object.assign({}, await getJSON('pass/' + r.pass.id)), r.day, r.point, use); }
  catch (e) { console.error('Airtable check-in failed for ' + key + ': ' + e.message); }
  return json(200, Object.assign({ ok: true }, r, { used: use, marked: true }));
}
