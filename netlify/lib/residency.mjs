/* Studio Experiments (residencies) picked after booking.

   Every resident has two: a Morning one and an Afternoon one (core.mjs SLOT), or just one of them
   with a one-studio pass (core.mjs oneStudio): once that's picked, there's nothing left to pick. Each residency
   runs in one slot (Live residencies → Slot), so the residency number says which slot a pick fills.

   Early-bird residents can book without residencies and pick them on My pass by
   TICKETS.residency.softBy, with a grace period until TICKETS.residency.pickBy. A pick is locked
   in: the resident can't change it. The team can, in Airtable (Residents → Morning residency /
   Afternoon residency, links to Live residencies): reconcile.mjs notices the change within 10
   minutes, updates the pass (so the scanner knows the new studio), moves the seat, and emails
   the resident. After pickBy the team assigns residencies to anyone who hasn't picked, the same way.

   Store keys:
     nopick/<pass id>    a resident with a residency still to pick (for reminders) */
import { TICKETS, overCaps, expName, expLive, expSlot, expTeens, inSlot, capIn, seatsTaken, oneStudio, slotsToPick, SLOT, SLOTS } from './core.mjs';
import { getJSON, setJSON, remove, listKeys, takeLock, dropLock, sold, queueAlert, recount, loadResidencies } from './store.mjs';
import { configured, pushResidency } from './airtable.mjs';
import { sendResidencyEmail } from './notify.mjs';

export function expLabel(n) { return expName(TICKETS.experiments[n - 1]); }
export function expNumber(label) {
  for (var i = 0; i < TICKETS.experiments.length; i++) if (expLabel(i + 1) === label) return i + 1;
  return 0;
}
export function todayIST() { return new Date((globalThis.__MBC_NOW || Date.now()) + 5.5 * 3600e3).toISOString().slice(0, 10); }
export function pickOpen() { return todayIST() <= TICKETS.residency.pickBy; }
/* past the soft deadline but still in the grace period */
export function pickGrace() { var t = todayIST(); return t > TICKETS.residency.softBy && t <= TICKETS.residency.pickBy; }

/* the residency number a pass has in a slot ('am' default; older passes only have the name) */
export function passExp(p, slot) {
  var S = SLOT[slot || 'am'];
  return (p && (p[S.n] || expNumber(p[S.r]))) || 0;
}
/* a resident pass with a residency still to pick */
export function needsPick(p) { return !!p && p.kind === 'resident' && slotsToPick(p).length > 0; }

/* seats left in each live Studio Experiment, for the pickers on My pass: one entry per slot it
   runs in (a "Both" residency is in the morning picker and the afternoon picker) */
export async function studios() {
  var s = await sold(), out = [];
  TICKETS.experiments.forEach(function (e, i) {
    var n = i + 1;
    if (!expLive(n)) return;
    SLOTS.forEach(function (slot) {
      if (inSlot(n, slot)) out.push({ n: n, label: expLabel(n), slot: slot, both: expSlot(n) === 'both', teens: expTeens(n), left: Math.max(0, capIn(n, slot) - seatsTaken(s, n, slot)) });
    });
  });
  return out;
}

/* Set one of a resident's residencies: residency n goes into its own slot. by: 'resident' (a
   first pick, must have a seat) or 'team' (an assignment or change from Airtable; goes ahead even
   when full, and tells the admins). want: 'am' or 'pm', needed for a residency that runs in both
   slots. Nobody gets the same residency in both slots. Returns { ok } or { ok: false, status, message }. */
export async function setResidency(passId, n, by, who, want) {
  await loadResidencies(n);
  var p = await getJSON('pass/' + passId);
  if (!p || p.kind !== 'resident') return { ok: false, status: 404, message: 'No resident pass found.' };
  if (p.void) return { ok: false, status: 409, message: 'This pass was cancelled.' };
  var label = expLabel(n), slot = expSlot(n);
  if (!label) return { ok: false, status: 422, message: 'Pick a Studio Experiment.' };
  if (!slot) return { ok: false, status: 409, message: label + ' has no Morning or Afternoon slot yet. Pick another.' };
  if (slot === 'both') {
    if (!SLOT[want]) return { ok: false, status: 422, message: label + ' runs in the mornings and the afternoons. Pick it in one of them.' };
    slot = want;
  } else if (SLOT[want] && want !== slot) return { ok: false, status: 409, message: label + ' runs only in the ' + SLOT[slot].label.toLowerCase() + 's.' };
  var S = SLOT[slot], word = S.label.toLowerCase(), other = slot === 'am' ? 'pm' : 'am';
  /* a one-studio pass: the team can move it to the other half of the day (which frees the first seat) */
  var one = oneStudio(p), O = SLOT[other];
  if (!one && passExp(p, other) === n) return { ok: false, status: 409, same: true, message: (p.name || 'This resident') + ' already has ' + label + ' in the ' + SLOT[other].label.toLowerCase() + 's. Pick a different one for the ' + word + 's.' };
  if (by === 'resident') {
    if (!expLive(n)) return { ok: false, status: 409, message: label + ' isn\'t open any more. Pick another.' };
    if (p.adult === false && !expTeens(n)) return { ok: false, status: 409, message: label + ' is for ages 18 and up. Pick one open to ages 13–17.' };
    if (one && p[O.r]) return { ok: false, status: 409, message: 'This pass is for one Studio Experiment, and it\'s already locked in: ' + p[O.r] + '. To change it, write to the team.' };
    if (p[S.r]) return { ok: false, status: 409, message: 'Your ' + word + ' residency is already locked in: ' + p[S.r] + '. To change it, write to the team.' };
    if (!pickOpen()) return { ok: false, status: 409, message: 'Picking closed on ' + TICKETS.residency.pickBy + '. The team will assign your residencies and email you.' };
  }
  if (passExp(p, slot) === n) return { ok: true, same: true, pass: p };

  var lock = await takeLock('lock/' + p.orderId, 30e3);
  if (!lock) return { ok: false, status: 409, message: 'Someone is updating this booking. Try again in a moment.' };
  try {
    var rec = await getJSON('paid/' + p.orderId);
    var r = rec && rec.residents.filter(function (x) { return x.pass === passId; })[0];
    if (!r) return { ok: false, status: 404, message: 'Booking not found.' };
    /* the pass as it is now: another pick may have been saved while we waited */
    p = (await getJSON('pass/' + passId)) || p;
    if (by === 'resident' && (p[S.r] || (one && p[O.r]))) return { ok: false, status: 409, message: 'A Studio Experiment was just locked in for this pass. Reload the page to see it.' };
    if (by === 'resident') {
      var left = capIn(n, slot) - seatsTaken(await sold(), n, slot);
      if (left <= 0) return { ok: false, status: 409, message: label + ' is full. Pick another one.' };
    }
    /* move the seat: the order's count key is rewritten from its residents */
    r[S.r] = n;
    if (one) r[O.r] = 0;
    await recount(p.orderId, rec);
    var over = rec.status === 'cancelled' ? [] : overCaps(await sold(), { exp: rec.use.exp.map(function (x, i) { return i === n - 1 ? 1 : 0; }) });
    await setJSON('paid/' + p.orderId, rec);

    var before = p[S.r];
    p[S.r] = label; p[S.n] = n;
    if (one) { p[O.r] = ''; p[O.n] = 0; }
    p.expBy = by; p.expAt = new Date().toISOString(); p.expPending = true;
    await setJSON('pass/' + passId, p);
    if (!needsPick(p)) await remove('nopick/' + passId);
    try { await pushResidency(p); p.expPending = false; p.expAirtable = [passExp(p, 'am'), passExp(p, 'pm')]; await setJSON('pass/' + passId, p); }
    catch (e) { console.error('Airtable residency failed for ' + passId + ': ' + e.message); }   /* reconcile.mjs tries again */
    if (over.length) await queueAlert('MBC residency over capacity', p.name + ' (' + p.ref + ') is now in ' + label + ' (' + word + ')' + (by === 'team' ? ', set by the team in Airtable' : '') + ', which is over its limit:\n- ' + over.join('\n- '));
    if (p.email) {
      try { await sendResidencyEmail(p.email, p.name, S.label + ': ' + label, by === 'team', p); }
      catch (e) { console.error('Residency email failed: ' + (e && (e.code || e.name))); }
    }
    return { ok: true, pass: p, before: before, who: who, slot: slot };
  } finally {
    await dropLock(lock);
  }
}

/* reconcile.mjs: bring the website and Airtable in line, slot by slot. Airtable wins when the
   team changed it there; the website wins when its own update didn't reach Airtable, or when
   Airtable's field is empty (the website never clears one).
   rows: [{ pass, rec, rec2 }]: the linked Live residencies rows, morning and afternoon ('' = none). */
export async function syncFromAirtable(rows, until) {
  var done = { changed: 0, pushed: 0 };
  if (!configured()) return done;
  await loadResidencies();
  var byRec = {};
  TICKETS.experiments.forEach(function (e, i) { if (e.rec) byRec[e.rec] = i + 1; });
  for (var i = 0; i < rows.length && until(); i++) {
    var row = rows[i], p = await getJSON('pass/' + row.pass);
    if (!p || p.kind !== 'resident' || p.void) continue;
    var cur = [passExp(p, 'am'), passExp(p, 'pm')], seen = [row.rec, row.rec2 || ''];
    var at = seen.map(function (rec) { return rec ? byRec[rec] || -1 : 0; });
    if (at.indexOf(-1) >= 0) continue;   /* a row the website hasn't copied yet: next run */
    var air = Array.isArray(p.expAirtable) ? p.expAirtable : [p.expAirtable || 0, 0];
    if (at[0] === cur[0] && at[1] === cur[1]) {
      if (air[0] !== cur[0] || air[1] !== cur[1] || p.expPending) { p.expAirtable = cur; p.expPending = false; await setJSON('pass/' + p.id, p); }
      continue;
    }
    if (oneStudio(p)) {
      /* both columns filled for a one-studio pass: the team has to choose; tell the admins once */
      if (at[0] && at[1]) {
        var told3 = 'onestudio/' + p.id + '/' + at.join('-');
        if (!(await getJSON(told3))) { await setJSON(told3, 1); await queueAlert('MBC one-studio pass with two residencies', p.name + ' (' + p.ref + ', ' + p.id + ') paid for one Studio Experiment, but has both a Morning and an Afternoon residency in Airtable (Residents): ' + at.map(expLabel).join(' and ') + '. Clear one of the two. The website keeps what it has until then.'); }
        continue;
      }
      /* moved to the other half of the day: one column cleared, the other filled */
      var to = at[0] ? 0 : 1;
      if (at[to] && !cur[to] && cur[1 - to] && !p.expPending && inSlot(at[to], SLOTS[to])) {
        var mv = await setResidency(p.id, at[to], 'team', 'Airtable', SLOTS[to]);
        if (mv.ok) done.changed++;
        continue;
      }
    }
    /* Airtable is behind (our update didn't reach it, or it's empty where we have one): send ours again */
    var behind = p.expPending || [0, 1].some(function (k) { return cur[k] && !at[k]; });
    if (behind) {
      if (cur.some(function (n) { return n && !(TICKETS.experiments[n - 1] || {}).rec; })) continue;   /* not in Live residencies yet */
      if (!p.expN && cur[0]) p.expN = cur[0];
      if (!p.expN2 && cur[1]) p.expN2 = cur[1];
      try { await pushResidency(p); p.expPending = false; p.expAirtable = cur; await setJSON('pass/' + p.id, p); done.pushed++; } catch (e) { /* next run */ }
      continue;
    }
    /* the team changed one (or both) in Airtable */
    for (var k = 0; k < 2; k++) {
      if (!at[k] || at[k] === cur[k]) continue;
      var want = at[k], slot = SLOTS[k];
      if (!inSlot(want, slot)) {   /* e.g. an Afternoon residency put in the Morning column: tell the admins once */
        var told = 'wrongcol/' + p.id + '/' + slot + '/' + want;
        if (await getJSON(told)) continue;
        await setJSON(told, 1);
        await queueAlert('MBC residency in the wrong column', p.name + ' (' + p.ref + ', ' + p.id + '): ' + expLabel(want) + ' is ' + (expSlot(want) ? 'an ' + SLOT[expSlot(want)].label : 'a') +
          ' residency but is in the ' + SLOT[slot].label + ' residency column in Airtable (Residents). Move it to the right column.');
        continue;
      }
      var r = await setResidency(p.id, want, 'team', 'Airtable', slot);
      if (r.ok) done.changed++;
      else if (r.same) {   /* the same residency in both columns: tell the admins once */
        var told2 = 'samecol/' + p.id + '/' + want;
        if (!(await getJSON(told2))) { await setJSON(told2, 1); await queueAlert('MBC residency in both columns', p.name + ' (' + p.ref + ', ' + p.id + '): ' + expLabel(want) + ' is in both their Morning and Afternoon residency columns in Airtable (Residents). A resident can be in only one group of it. Change one of them.'); }
      }
    }
  }
  return done;
}
