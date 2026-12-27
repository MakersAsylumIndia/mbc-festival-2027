/* Studio Experiment hosts on My pass: once their residency is Live, each host (and co-host)
   logs in with their email and sees
     - who has signed up for their Studio Experiment (name, email, under 18 or not; never the
       phone number, which only the team sees), and
     - the proposal the residency came from (read only), and
     - how many residents haven't picked a Studio Experiment in their slot yet ("Decide later",
       until TICKETS.residency.pickBy): any of them may still join.

   Who counts as a host: anyone whose role pass (rolepasses.mjs) has the role "Studio Experiment
   host" and the residency in its Studio Experiments. The proposal's sender gets that row by
   itself when the residency goes Live, and so does each co-host named on the proposal; the team
   can add a row by hand for anyone else (Role "Studio Experiment host", the residency linked in
   Studio Experiments).

   The sign-up lists come from a copy (config/hosting) that reconcile.mjs rebuilds every 10
   minutes from the passes, so a new sign-up shows within about 10 minutes. The copy also
   maps each proposal's Airtable row to its reference, so the page can link to it. */
import { TICKETS, expName, slotsToPick } from './core.mjs';
import { getJSON, setJSON, listKeys, loadResidencies } from './store.mjs';
import { ROLES } from './airtable.mjs';

var KEY = 'config/hosting', FRESH = 10 * 60e3;

/* rebuild the copy. Returns false if it ran out of time (the old copy stays). */
export async function buildHosting(until) {
  until = until || function () { return true; };
  var rosters = {}, apps = {}, undecided = { am: 0, pm: 0 }, keys = await listKeys('pass/');
  for (var i = 0; i < keys.length; i++) {
    if (!until()) return false;
    var p = await getJSON(keys[i]);
    /* a host of another Studio Experiment, here on their free residency (hostpick.mjs) */
    if (p && !p.void && p.kind === 'role' && p.attend) (rosters[p.attend] = rosters[p.attend] || []).push({ name: (p.name || '') + ' (host pass)', email: p.email || '', adult: true, slot: p.attendSlot });
    if (!p || p.void || p.kind !== 'resident') continue;
    /* a one-studio pass that hasn't picked could still join either half of the day */
    slotsToPick({ studios: p.studios, experiment: p.expN || p.experiment, experiment2: p.expN2 || p.experiment2 }).forEach(function (s) { undecided[s]++; });
    [p.expN, p.expN2].forEach(function (n, k) {
      if (n) (rosters[n] = rosters[n] || []).push({ name: p.name || '', email: p.email || '', adult: p.adult !== false, slot: k ? 'pm' : 'am' });
    });
  }
  var subs = await listKeys('apply/');
  for (var j = 0; j < subs.length; j++) {
    if (!until()) return false;
    var a = await getJSON(subs[j]);
    if (a && a.form === 'apply' && a.recordId) apps[a.recordId] = a.id;
  }
  Object.keys(rosters).forEach(function (n) { rosters[n].sort(function (x, y) { return x.name.localeCompare(y.name); }); });
  await setJSON(KEY, { at: new Date().toISOString(), rosters: rosters, apps: apps, undecided: undecided });
  return true;
}
/* rebuild if older than 10 minutes (reconcile.mjs) */
export async function refreshHosting(until) {
  var c = await getJSON(KEY);
  if (c && Date.now() - Date.parse(c.at) < FRESH) return false;
  return buildHosting(until);
}

/* the residency numbers this email hosts (none if they have no active host role) */
export async function hostedBy(email) {
  var l = await getJSON('rolepass/' + String(email || '').trim().toLowerCase()), p = l && await getJSON('pass/' + l.id);
  if (!p || p.void || (p.roles || []).indexOf(ROLES.host) < 0) return [];
  return (p.exps || []).filter(function (n) { return n >= 1; });
}

/* What My pass shows a host, or null if they host nothing */
export async function hostView(email) {
  var nums = await hostedBy(email);
  if (!nums.length) return null;
  await loadResidencies(Math.max.apply(null, nums));
  var c = await getJSON(KEY);
  if (!c) { await buildHosting(); c = (await getJSON(KEY)) || { rosters: {}, apps: {} }; }
  var list = [];
  nums.forEach(function (n) {
    var e = TICKETS.experiments[n - 1]; if (!e) return;
    /* a residency in both slots has two groups, each with its own seats: a list each */
    (e.slot === 'both' ? ['am', 'pm'] : [e.slot || '']).forEach(function (slot) {
      /* name, email and age only: an older copy may still hold phone numbers */
      var people = (c.rosters[n] || []).filter(function (x) { return e.slot !== 'both' || x.slot === slot; })
        .map(function (x) { return { name: x.name, email: x.email, adult: x.adult }; });
      list.push({ n: n, name: expName(e), slot: slot, both: e.slot === 'both', cap: e.slot === 'both' && slot === 'pm' ? (+e.cap2 || +e.cap || 0) : (+e.cap || 0), live: e.live !== false, teens: !!e.teens, residents: people,
        undecided: (c.undecided || {})[slot] || 0, pickBy: TICKETS.residency.pickBy,
        proposals: (e.apps || []).map(function (r) { return c.apps[r]; }).filter(Boolean) });
    });
  });
  return list.length ? { at: c.at || null, list: list } : null;
}

/* a proposal this email may read because they host the residency made from it (co-hosts), else null */
export async function hostedSub(email, ref) {
  if (!/^APP-[0-9A-F]{8}$/.test(String(ref || ''))) return null;
  var a = await getJSON('apply/' + ref);
  if (!a || a.form !== 'apply' || !a.recordId) return null;
  var nums = await hostedBy(email);
  if (!nums.length) return null;
  await loadResidencies(Math.max.apply(null, nums));
  return nums.some(function (n) { var e = TICKETS.experiments[n - 1]; return e && (e.apps || []).indexOf(a.recordId) >= 0; }) ? a : null;
}
