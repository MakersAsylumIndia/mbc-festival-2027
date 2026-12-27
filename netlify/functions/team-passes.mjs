/* All passes page, admins only (Netlify env MBC_ADMIN): every pass the website has issued,
   bought or given: residents, children and day passes from orders, and role passes (hosts,
   space hosts, speakers, award nominees, stall holders, volunteers and guests given a free
   pass on the team page). One row per pass (a person with several roles has one pass).
   GET → { passes: [{ id, kind, roles, name, email, phone, days, ref, test, status, claimed,
                      stay, exps }] }
   kind: resident | child | day | role. status: active | cancelled | stopped (a role pass whose
   roles were all taken away). Nothing is changed here. */
import { json, TICKETS } from '../lib/core.mjs';
import { readSession, daysFor } from '../lib/passes.mjs';
import { listKeys, getJSON } from '../lib/store.mjs';
import { isAdmin } from '../lib/checkin.mjs';
import { limited } from '../lib/limit.mjs';

var KIND = { resident: 'Resident', child: 'Child', day: 'Day pass' };

export function row(p) {
  var roles = p.kind === 'role' ? (p.roles || []).slice() : [KIND[p.kind] || p.kind];
  var status = !p.void ? 'active' : p.void.why === 'role' ? 'stopped' : 'cancelled';
  var exps = p.kind === 'resident' ? [p.experiment, p.experiment2].filter(Boolean)
    : p.kind === 'role' ? (p.exps || []).concat(p.attend ? [p.attend] : []).map(function (n, i, a) { var e = TICKETS.experiments[n - 1]; return (e ? e.name : 'No. ' + n) + (p.attend && i === a.length - 1 ? ' (attending)' : ''); }) : [];
  return {
    id: p.id, kind: p.kind, roles: roles, name: p.name || '', email: p.email || '', phone: p.phone || '',
    days: p.kind === 'child' ? TICKETS.days.slice() : daysFor(p), ref: p.ref || '', test: !!p.test, status: status,
    claimed: !!p.claimedAt, stay: !!p.stay, exps: exps
  };
}

export default async function (req) {
  if (req.method !== 'GET') return json(405, { message: 'Use GET.' });
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team || !isAdmin(s.email)) return json(403, { ok: false, message: 'Only an admin can see every pass.' });
  var lim = await limited('team-passes', req, null, s.email); if (lim) return lim;

  var ks = await listKeys('pass/'), recs = [];
  for (var i = 0; i < ks.length; i += 25) {      /* 25 at a time, so a big list stays quick */
    recs = recs.concat(await Promise.all(ks.slice(i, i + 25).map(function (k) { return getJSON(k).catch(function () { return null; }); })));
  }
  var passes = recs.filter(function (p) { return p && p.id && p.kind; }).map(row)
    .sort(function (a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()); });
  return json(200, { ok: true, passes: passes });
}
