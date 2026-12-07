/* Free passes an admin gives on the team page (team.html → team-free-passes.mjs): for anyone
   the team wants to invite (a partner, a guest, someone helping out).
   Blobs: freepass/<email> { name, email, phone, days: ['2027-01-18', …], meal, stay, note,
   by, at, edited, active, stopped }
   rolepasses.mjs turns each active one into a "Guest" row in Role passes and puts it on the
   person's pass: one pass per email, together with any other role they have. So the pass is
   emailed, shows on My pass and works at the scanner like any role pass, with only the days,
   meals and founder bed the admin picked.
   Founder bed: one of the beds in tickets-config.js (addons → bedsLeft). It's counted with the
   beds sold (a count/free_<tag>/… key), so it can't be sold to a buyer too; stopping the free
   pass, or unticking the bed, gives the bed back. */
import { TICKETS, zeroUse } from './core.mjs';
import { getJSON, setJSON, remove, listKeys, sold, countKey, takeLock, dropLock } from './store.mjs';
import { picTag } from './airtable.mjs';

var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function key(email) { return 'freepass/' + String(email || '').trim().toLowerCase(); }
function bedKey(email) { return countKey('free_' + picTag(email), Object.assign(zeroUse(), { beds: 1 })); }
function trim(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }

/* the quick picks on the team page */
export var PRESETS = { all: TICKETS.days.slice(), residency: TICKETS.days.slice(0, 5), festival: TICKETS.festivalDays.both.slice() };

/* the admin's answers → { errors: [..], g: the grant } */
export function cleanGrant(b) {
  b = b && typeof b === 'object' ? b : {};
  var g = { name: trim(b.name, 80), email: trim(b.email, 120).toLowerCase(), phone: trim(b.phone, 24), note: trim(b.note, 120),
    days: (Array.isArray(b.days) ? b.days : []).filter(function (d, i, a) { return TICKETS.days.indexOf(d) >= 0 && a.indexOf(d) === i; }).sort(),
    meal: b.meal === true, stay: b.stay === true };
  var e = [], dg = g.phone.replace(/\D/g, '').length;
  if (g.name.length < 2) e.push('Add their name.');
  if (!EMAIL.test(g.email)) e.push('Add a valid email.');
  if (dg < 8 || dg > 15) e.push('Add a phone number.');
  if (!g.days.length) e.push('Pick at least one day.');
  return { errors: e, g: g };
}

/* every free pass, newest first */
export async function listGrants() {
  var out = [];
  for (var k of await listKeys('freepass/')) { var g = await getJSON(k); if (g && g.email) out.push(g); }
  return out.sort(function (a, b) { return String(b.edited || b.at).localeCompare(String(a.edited || a.at)); });
}
export async function activeGrants() { return (await listGrants()).filter(function (g) { return g.active; }); }

/* give one (or change it). A founder bed only if one is left. → { ok, grant } or { ok: false, message } */
export async function saveGrant(g, by) {
  var l = await takeLock('lock/freepass', 30e3, 200);
  if (!l) return { ok: false, message: 'Someone else is saving a free pass. Try again in a moment.' };
  try {
    var old = await getJSON(key(g.email)), now = new Date().toISOString(), hadBed = !!(old && old.active && old.stay);
    if (g.stay && !hadBed) {
      var cap = TICKETS.addons[1].bedsLeft, taken = (await sold()).beds || 0;
      if (taken >= cap) return { ok: false, message: 'The founder beds are all taken (' + taken + ' of ' + cap + '). Save it without the bed, or free one up first.' };
      await setJSON(bedKey(g.email), { email: g.email, at: now, by: by });
    }
    if (!g.stay && hadBed) await remove(bedKey(g.email));
    var next = Object.assign({}, g, { by: (old && old.by) || by, at: (old && old.at) || now, active: true });
    if (old) { next.edited = now; next.editedBy = by; }
    delete next.stopped;
    await setJSON(key(g.email), next);
    return { ok: true, grant: next };
  } finally { await dropLock(l); }
}

/* stop one: its Guest row goes to "Not selected" and, with no other role, the pass stops working */
export async function stopGrant(email, by) {
  var l = await takeLock('lock/freepass', 30e3, 200);
  if (!l) return { ok: false, message: 'Someone else is saving a free pass. Try again in a moment.' };
  try {
    var g = await getJSON(key(email));
    if (!g || !g.active) return { ok: false, message: 'No free pass for that email.' };
    if (g.stay) await remove(bedKey(g.email));
    g.active = false; g.stopped = { at: new Date().toISOString(), by: by };
    await setJSON(key(g.email), g);
    return { ok: true, grant: g };
  } finally { await dropLock(l); }
}
