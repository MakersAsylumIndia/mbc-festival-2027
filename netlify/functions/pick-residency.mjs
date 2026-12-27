/* My pass: lock in one of a resident's two Studio Experiments (residencies), for a resident booked
   without it. The residency's number says which slot it fills (Morning or Afternoon).
   The resident can pick their own; the buyer can pick for anyone on their booking.
   A Studio Experiment host picks their one free residency here too (hostpick.mjs).
   Once picked it's locked: only the team can change it (in Airtable).
   Body: { pass: <pass id>, exp: <studio number>, slot: 'am' | 'pm' (needed when it runs in both) } */
import { json } from '../lib/core.mjs';
import { readSession, getPerson, normId } from '../lib/passes.mjs';
import { getJSON } from '../lib/store.mjs';
import { setResidency } from '../lib/residency.mjs';
import { setHostPick } from '../lib/hostpick.mjs';
import { view } from '../lib/account.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('pick-residency', req, context); if (lim) return lim;
  var s = await readSession(req); if (!s) return json(401, { ok: false, message: 'Log in again.' });
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var id = normId(b.pass), p = id && await getJSON('pass/' + id);
  if (!p) return json(404, { ok: false, message: 'Pass not found.' });
  if (p.kind === 'role') {
    if (p.email !== s.email) return json(403, { ok: false, message: 'Only the host can pick this.' });
    var h = await setHostPick(p.id, parseInt(b.exp, 10), 'host');
    return h.ok ? json(200, { ok: true, slot: h.slot, me: await view(s.email, s.team) }) : json(h.status || 409, { ok: false, message: h.message });
  }
  var person = await getPerson(s.email);
  var mine = p.email === s.email, buyer = !!(person && person.buyerOf.indexOf(p.orderId) >= 0);
  if (!mine && !buyer) return json(403, { ok: false, message: 'Only the resident or the person who booked can pick this.' });
  var r = await setResidency(p.id, parseInt(b.exp, 10), 'resident', s.email, b.slot === 'am' || b.slot === 'pm' ? b.slot : '');
  if (!r.ok) return json(r.status || 409, { ok: false, message: r.message });
  return json(200, { ok: true, experiment: r.pass.experiment, experiment2: r.pass.experiment2, slot: r.slot, me: await view(s.email, s.team) });
}
