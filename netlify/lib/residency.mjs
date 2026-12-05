/* Studio Experiments (residencies) picked after booking.

   Early-bird residents can book without a residency and pick one on My pass by
   TICKETS.residency.softBy, with a grace period until TICKETS.residency.pickBy. A pick is locked in: the resident can't change it. The team
   can, in Airtable (Residents → Studio Experiment): reconcile.mjs notices the change
   within 10 minutes, updates the pass (so the scanner knows the new studio), moves the
   seat, and emails the resident. After pickBy the team assigns a residency to anyone
   who hasn't picked, the same way.

   Store keys:
     nopick/<pass id>    a resident with no residency yet (for reminders) */
import { TICKETS, overCaps } from './core.mjs';
import { getJSON, setJSON, remove, listKeys, takeLock, dropLock, sold, queueAlert, countKey } from './store.mjs';
import { configured, pushResidency } from './airtable.mjs';
import { sendResidencyEmail } from './notify.mjs';

export function expLabel(n) { var e = TICKETS.experiments[n - 1]; return e ? e.name + ' · ' + e.theme : ''; }
export function expNumber(label) {
  for (var i = 0; i < TICKETS.experiments.length; i++) if (expLabel(i + 1) === label) return i + 1;
  return 0;
}
export function todayIST() { return new Date((globalThis.__MBC_NOW || Date.now()) + 5.5 * 3600e3).toISOString().slice(0, 10); }
export function pickOpen() { return todayIST() <= TICKETS.residency.pickBy; }
/* past the soft deadline but still in the grace period */
export function pickGrace() { var t = todayIST(); return t > TICKETS.residency.softBy && t <= TICKETS.residency.pickBy; }

/* seats left in each Studio Experiment, for the picker on My pass */
export async function studios() {
  var s = await sold();
  return TICKETS.experiments.map(function (e, i) { return { n: i + 1, label: expLabel(i + 1), left: Math.max(0, e.cap - ((s.exp || [])[i] || 0)) }; });
}

/* Set a resident's residency. by: 'resident' (a first pick, must have a seat) or 'team'
   (an assignment or change from Airtable; goes ahead even when full, and tells the admins).
   Returns { ok } or { ok: false, status, message }. */
export async function setResidency(passId, n, by, who) {
  var p = await getJSON('pass/' + passId);
  if (!p || p.kind !== 'resident') return { ok: false, status: 404, message: 'No resident pass found.' };
  if (p.void) return { ok: false, status: 409, message: 'This pass was cancelled.' };
  var label = expLabel(n);
  if (!label) return { ok: false, status: 422, message: 'Pick a Studio Experiment.' };
  if (by === 'resident') {
    if (p.experiment) return { ok: false, status: 409, message: 'Your residency is already locked in: ' + p.experiment + '. To change it, write to the team.' };
    if (!pickOpen()) return { ok: false, status: 409, message: 'Picking closed on ' + TICKETS.residency.pickBy + '. The team will assign your residency and email you.' };
  }
  if (p.experiment === label) return { ok: true, same: true, pass: p };

  var lock = await takeLock('lock/' + p.orderId, 30e3);
  if (!lock) return { ok: false, status: 409, message: 'Someone is updating this booking. Try again in a moment.' };
  try {
    var rec = await getJSON('paid/' + p.orderId);
    var r = rec && rec.residents.filter(function (x) { return x.pass === passId; })[0];
    if (!r) return { ok: false, status: 404, message: 'Booking not found.' };
    if (by === 'resident') {
      var left = (await studios())[n - 1].left;
      if (left <= 0) return { ok: false, status: 409, message: label + ' is full. Pick another one.' };
    }
    /* move the seat: the order's count key is rewritten from its residents */
    r.experiment = n;
    rec.use.exp = TICKETS.experiments.map(function (e, i) { return rec.residents.filter(function (x) { return x.experiment === i + 1; }).length; });
    var olds = await listKeys('count/' + p.orderId + '/'), next = countKey(p.orderId, rec.use);
    if (rec.status !== 'cancelled') await setJSON(next, { ref: rec.ref });
    for (var i = 0; i < olds.length; i++) if (olds[i] !== next) await remove(olds[i]);
    var over = rec.status === 'cancelled' ? [] : overCaps(await sold(), { exp: rec.use.exp.map(function (x, i) { return i === n - 1 ? 1 : 0; }) });
    await setJSON('paid/' + p.orderId, rec);

    var before = p.experiment;
    p.experiment = label; p.expBy = by; p.expAt = new Date().toISOString(); p.expPending = true;
    await setJSON('pass/' + passId, p);
    await remove('nopick/' + passId);
    try { await pushResidency(p); p.expPending = false; p.expAirtable = label; await setJSON('pass/' + passId, p); }
    catch (e) { console.error('Airtable residency failed for ' + passId + ': ' + e.message); }   /* reconcile.mjs tries again */
    if (over.length) await queueAlert('MBC residency over capacity', p.name + ' (' + p.ref + ') is now in ' + label + (by === 'team' ? ' (set by the team in Airtable)' : '') + ', which is over its limit:\n- ' + over.join('\n- '));
    if (p.email) {
      try { await sendResidencyEmail(p.email, p.name, label, by === 'team'); }
      catch (e) { console.error('Residency email failed: ' + (e && (e.code || e.name))); }
    }
    return { ok: true, pass: p, before: before, who: who };
  } finally {
    await dropLock(lock);
  }
}

/* reconcile.mjs: bring the website and Airtable in line. Airtable wins when the team
   changed it there; the website wins when its own update didn't reach Airtable. */
export async function syncFromAirtable(rows, until) {
  var done = { changed: 0, pushed: 0 };
  if (!configured()) return done;
  for (var i = 0; i < rows.length && until(); i++) {
    var row = rows[i], p = await getJSON('pass/' + row.pass);
    if (!p || p.kind !== 'resident' || p.void) continue;
    var cur = p.experiment || '', at = row.exp === TICKETS.residency.notChosen ? '' : row.exp;
    if (at === cur) { if (p.expAirtable !== at || p.expPending) { p.expAirtable = at; p.expPending = false; await setJSON('pass/' + p.id, p); } continue; }
    if (p.expPending) {   /* our last change didn't reach Airtable: send it again */
      try { await pushResidency(p); p.expPending = false; p.expAirtable = cur; await setJSON('pass/' + p.id, p); done.pushed++; } catch (e) { /* next run */ }
      continue;
    }
    var n = expNumber(at);
    if (!n) continue;   /* cleared, or a name the website doesn't know: leave it */
    var r = await setResidency(p.id, n, 'team', 'Airtable');
    if (r.ok) done.changed++;
  }
  return done;
}
