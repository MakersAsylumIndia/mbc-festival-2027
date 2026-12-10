/* Role passes: free passes for the people the team selects. Only volunteers get a meal pass
   with theirs; everyone else pays for meals at the counter, like a day-pass holder.
   Who (read from the tables the team already uses; airtable.mjs rolePassData):
   - Studio Experiment host: the proposal linked to a Live residency (Application), and each
     co-host named on that proposal (its Co-hosts column);
   - Space host: the studio's contact (Space offers row linked as its Studio);
   - Speaker: the application linked to a Live row in Live speakers;
   - Award nominee: a nomination ticked "Show on website" (the nominator if it's their own
     project, otherwise the maker they named);
   - Volunteer: Status "Confirmed";
   - Stall holder: a Maker Market stall whose Status is "Paid" (paid on the website, or marked
     Paid by the team for a free stall): the contact person, and the helper named in the row
     (Helper name / email / phone), for the stall's days (Sat, Sun or both);
   - Guest: a free pass an admin gave on the team page (freepass.mjs), with the days, meals and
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
   a role is added. A person with no Active row left: the pass stops working (void); it comes
   back if they're selected again. */
import { TICKETS } from './core.mjs';
import { getJSON, setJSON, listKeys } from './store.mjs';
import { newPassId, addToPerson } from './passes.mjs';
import { rolePassData, writeRolePassRows, ROLES } from './airtable.mjs';
import { activeGrants } from './freepass.mjs';
import { sendRolePassEmail, niceDays, mailReady } from './notify.mjs';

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

export async function syncRolePasses(until) {
  until = until || function () { return true; };
  var d = await rolePassData(), now = new Date().toISOString(), done = { added: 0, changed: 0, passes: 0, emailed: 0, stopped: 0 };
  /* free passes from the team page (admins): a Guest row each, with the grant's days, meals and bed */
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
    var link = await getJSON('rolepass/' + email), p = link && await getJSON('pass/' + link.id), fresh = !p;
    if (!p) {
      p = { id: newPassId(), kind: 'role', ref: 'ROLE', orderId: null, test: false, claimedAt: now, mailed: [] };
      await setJSON('rolepass/' + email, { id: p.id });
    }
    var named = g.filter(function (r) { return r.name; })[0] || g[0], phoned = g.filter(function (r) { return r.phone; })[0];
    var next = Object.assign({}, p, {
      email: email, name: named.name || email, phone: phoned ? phoned.phone : '', meal: g.some(function (r) { return r.role === ROLES.volunteer || (r.grant && r.grant.meal); }),
      stay: g.some(function (r) { return !!(r.grant && r.grant.stay); }),
      roles: ORDER.filter(function (x) { return g.some(function (r) { return r.role === x; }); }),
      days: uniq([].concat.apply([], g.map(daysOf))).sort(),
      exps: uniq([].concat.apply([], g.map(function (r) { return (r.exps || []).map(function (x) { return d.nOf[x]; }).filter(Boolean); }))).sort(function (a, b) { return a - b; })
    });
    delete next.void;
    if (fresh || !same(p, next)) { await setJSON('pass/' + next.id, next); done.passes++; }
    if (fresh || p.void) await addToPerson(email, { pass: next.id, phone: next.phone });
    /* email: when it's new, or a role was added (each role once) */
    var had = p.mailed || [], added = next.roles.filter(function (x) { return had.indexOf(x) < 0; });
    var sentNow = false;
    if (added.length && mail) {
      try {
        await sendRolePassEmail(email, next, had.length ? added : null);
        next.mailed = uniq(had.concat(added)); await setJSON('pass/' + next.id, next); done.emailed++; sentNow = true;
      } catch (e) { console.error('Role pass email failed for ' + next.id + ': ' + (e && (e.code || e.name))); }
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
      if (q && !q.void) { q.void = { at: now, why: 'role' }; await setJSON('pass/' + q.id, q); done.stopped++; }
    }
  }

  var ups = Object.keys(edits).map(function (k) { return edits[k]; });
  if (ups.length) { await writeRolePassRows([], ups); done.changed = ups.length; }
  return done;
}
