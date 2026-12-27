/* A free residency for Studio Experiment hosts (and co-hosts): one other Studio Experiment, in the
   half of the day they don't host. A morning host picks an afternoon one, an afternoon host a
   morning one; someone who hosts in both halves has no free half, so nothing to pick.

   They pick it on My pass until TICKETS.residency.pickBy (pick-residency.mjs). Like a resident's
   pick it's locked: only the team changes it, in Airtable (Role passes → Free residency), any time.
   rolepasses.mjs brings the two in line every 10 minutes. It's optional: nobody is assigned one.

   The seat is a real one: it's counted with the seats sold (a count/hostpick_<pass id>/… key), so
   it can't be sold to a buyer too. It doesn't use up one of the Resident passes for sale.
   Someone who stops being a host loses the pick, and the seat goes back.

   Store: hostpick/<pass id> { n, slot, by, at, rec, air }: n the residency (0: none), rec the Role
   passes row it's written on, air what that row said last time (so a change by the team shows).
   The pass has a copy (attend, attendSlot) for My pass, the scanner and the lists. */
import { TICKETS, overCaps, expName, expLive, expSlot, inSlot, capIn, seatsTaken, zeroUse, SLOT, SLOTS } from './core.mjs';
import { getJSON, setJSON, remove, listKeys, takeLock, dropLock, sold, countKey, queueAlert, loadResidencies } from './store.mjs';
import { pickOpen } from './residency.mjs';
import { sendHostPickEmail } from './notify.mjs';

function key(id) { return 'hostpick/' + id; }
function name(n) { return expName(TICKETS.experiments[n - 1]) || 'No. ' + n; }

/* the halves of the day a host has free: ['pm'], ['am'], or none. Also none while a residency they
   host has no slot yet: we can't tell. p.hosts: the residencies they host (not a space host's). */
export function freeSlots(p) {
  var h = (p && p.kind === 'role' && !p.void && p.hosts) || [];
  if (!h.length || h.some(function (n) { return !expSlot(n); })) return [];
  return SLOTS.filter(function (s) { return !h.some(function (n) { return inSlot(n, s); }); });
}
/* can they pick one on My pass now? */
export function canPick(p) { return !!p && !p.attend && freeSlots(p).length > 0; }

/* the pass's copy of the pick */
export function copyPick(p, pick) {
  if (pick && pick.n) { p.attend = pick.n; p.attendSlot = pick.slot; } else { delete p.attend; delete p.attendSlot; }
  return p;
}
async function setSeat(id, n, slot) {
  var who = 'hostpick_' + id, next = '';
  if (n) {
    var use = zeroUse(); while (use.exp.length < n) { use.exp.push(0); use.exp2.push(0); }
    use.exp[n - 1] = 1; if (slot === 'pm') use.exp2[n - 1] = 1;
    next = countKey(who, use); await setJSON(next, { pass: id });
  }
  for (var k of await listKeys('count/' + who + '/')) if (k !== next) await remove(k);
}

/* by: 'host' (their own first pick, needs a seat) or 'team' (from Airtable: goes ahead even when full,
   and tells the admins). Returns { ok, pass, slot } or { ok: false, status, message }. */
export async function setHostPick(id, n, by) {
  await loadResidencies(n);
  var p = await getJSON('pass/' + id);
  if (!p || p.kind !== 'role' || p.void) return { ok: false, status: 404, message: 'No host pass found.' };
  var free = freeSlots(p), label = expName(TICKETS.experiments[n - 1]);
  if (!free.length) return { ok: false, status: 409, message: 'This pass has no free half of the day for another Studio Experiment.' };
  if (!label || !expSlot(n)) return { ok: false, status: 422, message: 'Pick a Studio Experiment.' };
  var slot = free.filter(function (s) { return inSlot(n, s); })[0];
  if (!slot) return { ok: false, status: 409, message: label + ' runs at the same time as the one you host. Pick one in the ' + SLOT[free[0]].label.toLowerCase() + 's.' };
  if (by === 'host') {
    if (!expLive(n)) return { ok: false, status: 409, message: label + ' isn\'t open any more. Pick another.' };
    if (!pickOpen()) return { ok: false, status: 409, message: 'Picking closed on ' + TICKETS.residency.pickBy + '. Write to the team if you\'d still like to join one.' };
  }
  var lock = await takeLock('lock/hostpick_' + id, 30e3);
  if (!lock) return { ok: false, busy: true, status: 409, message: 'Your pass is being updated. Try again in a moment.' };
  try {
    var old = (await getJSON(key(id))) || {};
    if (by === 'host') {
      if (old.n) return { ok: false, status: 409, message: 'Your free residency is already locked in: ' + name(old.n) + '. To change it, write to the team.' };
      if (capIn(n, slot) - seatsTaken(await sold(), n, slot) <= 0) return { ok: false, status: 409, message: label + ' is full. Pick another one.' };
    }
    await setSeat(id, n, slot);
    var pick = Object.assign({}, old, { n: n, slot: slot, by: by, at: new Date().toISOString() });
    await setJSON(key(id), pick);
    p = copyPick((await getJSON('pass/' + id)) || p, pick);
    await setJSON('pass/' + id, p);
    var mine = zeroUse(); while (mine.exp.length < n) mine.exp.push(0); mine.exp[n - 1] = 1;
    var over = overCaps(await sold(), mine);
    if (over.length) await queueAlert('MBC residency over capacity', p.name + ' (host pass ' + id + ') is now in ' + label + ' as their free residency' + (by === 'team' ? ', set by the team in Airtable' : '') + ', which is over its limit:\n- ' + over.join('\n- '));
  } finally { await dropLock(lock); }
  if (p.email) {
    try { await sendHostPickEmail(p.email, p.name, SLOT[slot].label + 's, ' + SLOT[slot].time + ': ' + label, by === 'team'); }
    catch (e) { console.error('Host pick email failed: ' + (e && (e.code || e.name))); }
  }
  return { ok: true, pass: p, slot: slot };
}

/* give the seat back (the team cleared it in Airtable, or they're not a host any more) */
export async function dropHostPick(id) {
  var old = await getJSON(key(id)); if (!old) return;
  await setSeat(id, 0); await setJSON(key(id), { n: 0, rec: old.rec || '', air: old.air || 0 });
}

/* rolepasses.mjs, for each host: the pick and the host's Role passes row, brought in line.
   row: that row ({ rec, attend: [Live residencies records] }), nOf: record → number.
   Returns { pick, write }: write is what the row should say (null: leave it). After Airtable has
   it, call seen(). */
export async function syncHostPick(p, row, nOf) {
  var id = p.id, pick = (await getJSON(key(id))) || { n: 0 }, cur = pick.n || 0;
  var link = (row.attend || [])[0], at = link ? nOf[link] || -1 : 0;
  if (at < 0) return { pick: pick, write: null };   /* a residency the website doesn't know yet: next run */
  var known = pick.rec === row.rec;                 /* have we seen this row before? */
  if (at !== cur && (known ? at !== (pick.air || 0) : at)) {   /* the team changed it */
    if (!at) { await dropHostPick(id); return { pick: (await getJSON(key(id))) || { n: 0 }, write: null }; }
    var r = await setHostPick(id, at, 'team');
    if (r.ok) return { pick: await getJSON(key(id)), write: null };
    var told = 'hostpickno/' + id + '/' + at;
    if (!r.busy && r.status !== 404 && !(await getJSON(told))) {
      await setJSON(told, 1);
      await queueAlert('MBC host\'s free residency can\'t be set', p.name + ' (' + id + '): ' + name(at) + ' is linked in Airtable (Role passes → Free residency), but the website can\'t use it: ' + r.message + ' Until it\'s changed, the website keeps ' + (cur ? name(cur) : 'none') + '.');
    }
    return { pick: pick, write: null };
  }
  if (at === cur) return { pick: pick, write: null };
  var rec = Object.keys(nOf).filter(function (k) { return nOf[k] === cur; })[0];
  return { pick: pick, write: cur ? (rec ? [rec] : null) : [] };
}
/* the row now says n */
export async function seen(id, rec, n) {
  var pick = await getJSON(key(id));
  if (!pick) { if (!n) return; pick = { n: 0 }; }
  if (pick.rec === rec && (pick.air || 0) === n) return;
  pick.rec = rec; pick.air = n; await setJSON(key(id), pick);
}
