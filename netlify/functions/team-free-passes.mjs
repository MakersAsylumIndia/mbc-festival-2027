/* Free passes, admins only (Netlify env MBC_ADMIN, and on the team list): the "Free passes"
   menu on team.html. freepass.mjs keeps them; rolepasses.mjs makes the pass and emails it.
   GET                                   → { ok, list: [grant + pass status], presets, days, beds }
   POST { action: 'save', name, email, phone, days: ['2027-01-18', …], stay, note }
                                         → give a free pass (or change the one that email has)
   POST { action: 'stop', email }        → stop it (with no other role, the pass stops working)
   After a change the passes are brought up to date straight away when Airtable answers in
   time; otherwise role-passes.mjs does it within 30 minutes. */
import { json, TICKETS } from '../lib/core.mjs';
import { readSession } from '../lib/passes.mjs';
import { isAdmin } from '../lib/checkin.mjs';
import { limited } from '../lib/limit.mjs';
import { getJSON, sold } from '../lib/store.mjs';
import { listGrants, cleanGrant, saveGrant, stopGrant, PRESETS } from '../lib/freepass.mjs';
import { syncRolePasses } from '../lib/rolepasses.mjs';
import { configured } from '../lib/airtable.mjs';

async function state() {
  var list = await listGrants();
  for (var g of list) {
    var l = await getJSON('rolepass/' + g.email), p = l && await getJSON('pass/' + l.id);
    g.pass = p ? { id: p.id, void: !!p.void, roles: p.roles || [], mailed: (p.mailed || []).indexOf('Guest') >= 0 } : null;
  }
  var cap = TICKETS.addons[1].bedsLeft;
  return { ok: true, list: list, presets: PRESETS, days: TICKETS.days, beds: { cap: cap, taken: (await sold()).beds || 0 } };
}

export default async function (req) {
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team || !isAdmin(s.email)) return json(403, { ok: false, message: 'Only an admin can give free passes.' });
  var lim = await limited('team-free', req, null, s.email); if (lim) return lim;
  if (req.method === 'GET') return json(200, await state());
  if (req.method !== 'POST') return json(405, { ok: false, message: 'Use GET or POST.' });
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var r;
  if (b.action === 'stop') r = await stopGrant(String(b.email || '').trim().toLowerCase(), s.email);
  else if (b.action === 'save') {
    var c = cleanGrant(b);
    if (c.errors.length) return json(422, { ok: false, errors: c.errors, message: c.errors[0] });
    r = await saveGrant(c.g, s.email);
  } else return json(400, { ok: false, message: 'Unknown action.' });
  if (!r.ok) return json(409, r);
  /* make or change the pass now, if Airtable answers in time (role-passes.mjs catches up otherwise) */
  var synced = false;
  if (configured()) {
    var end = Date.now() + 7000;
    try { var run = await syncRolePasses(function () { return Date.now() < end; }); synced = !run.busy && Date.now() < end; }
    catch (e) { console.error('Free pass sync failed: ' + e.message); }
  }
  return json(200, Object.assign(await state(), { saved: r.grant.email, synced: synced }));
}
