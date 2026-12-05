/* Team app: look up a scanned pass for a checkpoint. Changes nothing.
   Only for team members (emails in Netlify env MBC_TEAM), logged in.
   Body: { qr | code, point (a checkpoint id from tickets-config.js), day: 'YYYY-MM-DD', exp (studio attendance: the studio number) } */
import { json } from '../lib/core.mjs';
import { readSession } from '../lib/passes.mjs';
import { passIdFrom, check } from '../lib/checkin.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team) return json(403, { ok: false, message: 'This email isn\'t on the MBC team list.' });
  var lim = await limited('team', req, null, s.email); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var r = await check(passIdFrom(b), String(b.point || ''), String(b.day || ''), b.exp);
  if (r.error) return json(r.notFound ? 404 : 422, { ok: false, message: r.error });
  return json(200, Object.assign({ ok: true }, r));
}
