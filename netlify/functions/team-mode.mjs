/* Team app: is the scanner in test mode?
   GET  → { ok, test, started, opens, today, hm, now, admin, offBy }
   POST { test: true | false } → switch test mode on or off. Only for emails in
   Netlify env MBC_ADMIN, and only before the event starts (17 Jan): from then on
   the scanner always follows the date and time. */
import { json } from '../lib/core.mjs';
import { readSession } from '../lib/passes.mjs';
import { scanMode, setTestMode } from '../lib/checkin.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req) {
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team) return json(403, { ok: false, message: 'This email isn’t on the MBC team list.' });
  var lim = await limited('team', req, null, s.email); if (lim) return lim;
  var m = await scanMode(s.email);
  if (req.method === 'POST') {
    if (!m.admin) return json(403, { ok: false, message: m.started ? 'The festival has started: the scanner follows the date and time now.' : 'Only an admin can switch test mode.' });
    var b; try { b = await req.json(); } catch (e) { b = {}; }
    await setTestMode(!!b.test, s.email);
    m = await scanMode(s.email);
  }
  return json(200, Object.assign({ ok: true }, m));
}
