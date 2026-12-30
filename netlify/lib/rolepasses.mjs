/* Role passes: free passes for the people the team selects. None of them
   includes meals, volunteers' included: everyone buys their own food (decided 26 Dec 2026).
   Who (read from the tables the team already uses; airtable.mjs rolePassData):
   - Studio Experiment host: the proposal linked to a Live residency (Application), and each
     co-host named on that proposal (its Co-hosts column);
   - Space host: the studio's contact (Space offers row linked as its Studio);
   - Speaker: the application linked to a Live row in Live speakers;
   - Award nominee: a nomination ticked "Show on website" (the nominator if it's their own
     project, otherwise the maker they named);
   - Volunteer: Status "Confirmed";
   - Stall holder: a Maker Market stall whose Status is "Paid" (paid on the website) or
     "Approved-Free" (the team made it free): the contact person, and the helper named in the row
     (Helper name / email / phone), for the stall's days (Sat, Sun or both);
   - Guest: a free pass an admin gave on the team page (freepass.mjs), with the days and
     founder bed the admin picked.
   Each one becomes a row in "Role passes" (Added by: Website, Key says where it came from).
   The team can also add rows by hand for anyone else (an extra maker); those have no Key.
   When the source stops being selected, the website sets the row to "Not selected"; when it's
   selected again, back to "Active". "Cancelled" is the team's, and the website never changes it.
   The website only writes name, email and phone when it adds a row, so the team can correct them.

   Passes: one per email, with every Active role on it (one QR code). Days:
   hosts, space hosts and volunteers the whole week; speakers their talk day and both Festival
   days; award nominees both Festival days; stall holders their stall's days (both Festival days if
   the team added the row by hand); guests the days the admin picked. The pass is emailed when it's made, and again when
   a role is added. Studio Experiment hosts also get one free residency, in the half of the day they
   don't host (hostpick.mjs). A person with no Active row left: the pass stops working (void); it comes
   back if they're selected again. */
import { TICKETS } from './core.mjs';
import { getJSON, setJSON, listKeys, loadResidencies, queueAlert, takeLock, dropLock } from './store.mjs';
import { newPassId, addToPerson } from './passes.mjs';
import { rolePassData, writeRolePassRows, ROLES } from './airtable.mjs';
import { activeGrants } from './freepass.mjs';
import { sendRolePassEmail, sendHostInvite, niceDays, mailReady } from './notify.mjs';
import { syncHostPick, dropHostPick, copyPick, canPick, freeSlots, seen } from './hostpick.mjs';
import { pickOpen } from './residency.mjs';

var ORDER = [ROLES.host, ROLES.space, ROLES.speaker, ROLES.nominee, ROLES.stall, ROLES.volunteer, ROLES.guest];
var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* 'Wed 20 Jan' → '2027-01-20' (a festival day), or '' */
export function talkDate(label) {
  var m = /(\d{1,2})/.exec(String(label || '')); if (!m) return '';
  return TICKETS.days.filter(function (d) { return +d.slice(8) === +m[1]; })[0] || '';
}
export function daysOf(row) {
  var both = TICKETS.festivalDays.both;
  if (row.role === ROLES.speaker) { var t = talkDate(row.talkDay); return uniq((t ? [t] : []).concat(both)).sort(); }
  if (row.role === ROLES.nominee) return both.slice();
  if (row.role === ROLES.stall) { var fd = TICKETS.festivalDays; return (row.stallDays === 'Sat 23 Jan' ? fd.sat : row.stallDays === 'Sun 24 Jan' ? fd.sun : both).slice(); }
  if (row.role === ROLES.guest) return ((row.grant && row.grant.days) || []).slice().sort();   /* the days the admin picked (none: the free pass was stopped) */
  if (ORDER.indexOf(row.role) >= 0) return TICKETS.days.slice();
  return [];   /* no role picked yet */
}
function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

/* One run at a time: Netlify starts a slow scheduled function again while the first is still going,
   and two at once can email the same person twice. A second run stops at once ({ busy: true }).
   The lock outlives any run (Netlify stops them after 30 seconds). */
export async function syncRolePasses(until) {
  var lock = await takeLock('lock/rolepasses', 45e3);
  if (!lock) return { busy: true };
  try { return await sync(until); } finally { await dropLock(lock); }
}
async function sync(until) {
  until = until || function () { return true; };
  await loadResidencies();
  var marks = [];   /* hosts' free residencies: what their rows say once this run's changes are in Airtable */
  var d = await rolePassData(), now = new Date().toISOString(), done = { added: 0, changed: 0, passes: 0, emailed: 0, stopped: 0 };
  /* free passes from the team page (admins): a Guest row each, with the grant's days and bed */
  var grantOf = {};
  (await activeGrants()).forEach(function (g) {
    var k = 'guest/' + g.email; grantOf[k] = g;
    d.people.push({ key: k, role: ROLES.guest, name: g.name, email: g.email, phone: g.phone, for: g.note || 'Free pass' });
  });
  d.rows.forEach(function (r) { if (grantOf[r.key]) r.grant = grantOf[r.key]; });
  var stallDays = {}; d.people.forEach(function (p) { if (p.stallDays) stallDays[p.key] = p.stallDays; });   /* a stall's days, from its row (not kept in Role passes) */
  d.rows.forEach(function (r) { if (stallDays[r.key]) r.stallDays = stallDays[r.key]; });
  var rows = d.rows, byKey = {}, wanted = {}, creates = [], edits = {};
  function edit(r, k, v) { if (r[k] === v || (Array.isArray(v) && same(r[k], v))) return; r[k] = v; (edits[r.rec] = edits[r.rec] || { rec: r.rec })[k] = v; }
  rows.forEach(function (r) { if (r.key) byKey[r.key] = r; });

  /* 1. the website's own rows follow the selections */
  d.people.forEach(function (p) {
    if (wanted[p.key]) return; wanted[p.key] = true;
    var r = byKey[p.key];
    if (!r) {
      var n = { key: p.key, role: p.role, status: 'Active', by: 'Website', name: p.name, email: p.email, phone: p.phone, for: p.for || '', talkDay: p.talkDay || '', exps: p.exps || [], pass: '', sent: '' };
      if (p.stallDays) n.stallDays = p.stallDays;
      if (grantOf[p.key]) n.grant = grantOf[p.key];
      n.days = niceDays(daysOf(n)); creates.push(n); return;
    }
    if (r.status === 'Not selected') edit(r, 'status', 'Active');
    edit(r, 'for', p.for || '');
    if (p.talkDay !== undefined) edit(r, 'talkDay', p.talkDay || '');
    if (p.exps) edit(r, 'exps', p.exps);
  });
  rows.forEach(function (r) { if (r.key && !wanted[r.key] && r.status === 'Active') edit(r, 'status', 'Not selected'); });
  if (creates.length) {
    var ids = await writeRolePassRows(creates, []);
    creates.forEach(function (n, i) { n.rec = ids[i]; rows.push(n); });
    done.added = creates.length;
  }
  rows.forEach(function (r) { var t = niceDays(daysOf(r)); if (r.days !== t) edit(r, 'days', t); });

  /* 2. one pass per email for every Active row */
  var groups = {};
  rows.forEach(function (r) {
    var e = String(r.email || '').trim().toLowerCase();
    if (r.status !== 'Active' || !EMAIL.test(e) || !daysOf(r).length) return;
    (groups[e] = groups[e] || []).push(r);
  });
  var mail = mailReady() || globalThis.__MBC_MAIL, emails = Object.keys(groups);
  for (var i = 0; i < emails.length && until(); i++) {
    var email = emails[i], g = groups[email];
    var link = await getJSON('rolepass/' + email), p = link && await getJSON('pass/' + link.id), fresh = !p, back = !!(p && p.void);
    if (!p) {
      p = { id: newPassId(), kind: 'role', ref: 'ROLE', orderId: null, test: false, claimedAt: now, mailed: [] };
      await setJSON('rolepass/' + email, { id: p.id });
    }
    var named = g.filter(function (r) { return r.name; })[0] || g[0], phoned = g.filter(function (r) { return r.phone; })[0];
    var next = Object.assign({}, p, {
      email: email, name: named.name || email, phone: phoned ? phoned.phone : '', meal: false,
      stay: g.some(function (r) { return !!(r.grant && r.grant.stay); }),
      roles: ORDER.filter(function (x) { return g.some(function (r) { return r.role === x; }); }),
      days: uniq([].concat.apply([], g.map(daysOf))).sort(),
      exps: uniq([].concat.apply([], g.map(function (r) { return (r.exps || []).map(function (x) { return d.nOf[x]; }).filter(Boolean); }))).sort(function (a, b) { return a - b; })
    });
    delete next.void;
    /* the residencies they host (a space host's aren't), and their own free one */
    var hrows = g.filter(function (r) { return r.role === ROLES.host; }).sort(function (a, b) { return a.rec < b.rec ? -1 : 1; });
    var hosts = uniq([].concat.apply([], hrows.map(function (r) { return (r.exps || []).map(function (x) { return d.nOf[x]; }).filter(Boolean); }))).sort(function (a, b) { return a - b; });
    if (hosts.length) next.hosts = hosts; else delete next.hosts;
    if (hosts.length) {
      if (!same(p.hosts, hosts)) { await setJSON('pass/' + next.id, next); p = Object.assign({}, next); done.passes++; }   /* the pick reads the saved pass */
      var hp = await syncHostPick(next, hrows[0], d.nOf), had1 = next.attend;
      copyPick(next, hp.pick);
      if (hp.write) edit(hrows[0], 'attend', hp.write);
      marks.push([next.id, hrows[0]]);
      if (next.attend && freeSlots(next).indexOf(next.attendSlot) < 0) await clash(next);
      if (next.attend !== had1) p = (await getJSON('pass/' + next.id)) || p;
    } else if (p.attend) { await freeSeat(next, g); }
    if (fresh || !same(p, next)) { await setJSON('pass/' + next.id, next); done.passes++; }
    if (fresh || back) await addToPerson(email, { pass: next.id, phone: next.phone });
    /* email: when it's new, or a role was added (each role once) */
    var had = p.mailed || [], added = next.roles.filter(function (x) { return had.indexOf(x) < 0; });
    var sentNow = false;
    if (added.length && mail) {
      try {
        var tell = !next.invited && invite(next);
        await sendRolePassEmail(email, next, had.length ? added : null, tell);
        if (tell) next.invited = true;
        next.mailed = uniq(had.concat(added)); await setJSON('pass/' + next.id, next); done.emailed++; sentNow = true;
      } catch (e) { console.error('Role pass email failed for ' + next.id + ': ' + (e && (e.code || e.name))); }
    }
    /* hosts whose pass went out before free residencies existed (or before their slot was set): told once */
    else if (mail && !next.invited && invite(next)) {
      try { await sendHostInvite(email, next); next.invited = true; await setJSON('pass/' + next.id, next); done.invited = (done.invited || 0) + 1; }
      catch (e) { console.error('Host invite failed for ' + next.id + ': ' + (e && (e.code || e.name))); }
    }
    g.forEach(function (r) {
      edit(r, 'pass', next.id);
      if (sentNow && (!r.sent || added.indexOf(r.role) >= 0)) edit(r, 'sent', now);
    });
  }

  /* 3. people with no Active row left: their pass stops working */
  if (until()) {
    var keys = await listKeys('rolepass/');
    for (var j = 0; j < keys.length && until(); j++) {
      var em = keys[j].slice(9); if (groups[em]) continue;
      var l = await getJSON(keys[j]), q = l && await getJSON('pass/' + l.id);
      if (q && !q.void) { if (q.attend) await freeSeat(q, []); delete q.hosts; q.void = { at: now, why: 'role' }; await setJSON('pass/' + q.id, q); done.stopped++; }
    }
  }

  var ups = Object.keys(edits).map(function (k) { return edits[k]; });
  if (ups.length) { await writeRolePassRows([], ups); done.changed = ups.length; }
  for (var m = 0; m < marks.length; m++) { var a0 = (marks[m][1].attend || [])[0]; if (!a0 || d.nOf[a0]) await seen(marks[m][0], marks[m][1].rec, a0 ? d.nOf[a0] : 0); }
  return done;

  /* not a host any more: their free seat goes back, and the team hears about it */
  async function freeSeat(q) {
    var was = TICKETS.experiments[q.attend - 1];
    await dropHostPick(q.id); copyPick(q, null);
    rows.forEach(function (r) { if (r.pass === q.id && (r.attend || []).length) edit(r, 'attend', []); });
    await queueAlert('MBC host\'s free residency given back', q.name + ' (' + q.id + ') isn\'t a Studio Experiment host any more, so their free seat in ' + ((was && was.name) || 'a residency') + ' is open again.');
  }
}
/* tell this host they can pick one? (hostInvite in tickets-config.js switches the email off) */
function invite(p) { return TICKETS.residency.hostInvite !== false && pickOpen() && canPick(p); }
/* the residency they host moved into the same half of the day as their free one: tell the admins once */
async function clash(p) {
  if (!p.hosts.length) return;
  var k = 'hostclash/' + p.id + '/' + p.attend + '-' + p.attendSlot; if (await getJSON(k)) return;
  await setJSON(k, 1);
  await queueAlert('MBC host is in two places at once', p.name + ' (' + p.id + ') hosts a Studio Experiment in the same half of the day as their free residency. Change or clear Free residency on their row in Airtable (Role passes).');
}
