/* Runs by itself every 10 minutes (a Netlify scheduled function; it has no web address).
   1. Finishes paid orders that stopped half way (passes, counts, Airtable).
   2. Asks Razorpay about orders nobody confirmed (the browser closed and the webhook
      was missed): a payment the bank approved is collected and ticketed. Unpaid orders are deleted
      after 5 days, with their names and contact details.
   3. Emails the admins (MBC_ADMIN): orders that need a check, cancellations, refunds,
      and anything still stuck after 30 minutes.
   4. Clears old rate-limit markers.
   0. Copies the Airtable table Live residencies (the Studio Experiments on the website).
   5. Residencies: picks up the team's changes in Airtable (Residents → Residency),
      reminds residents who haven't picked (7 days and 1 day before the 4 Jan deadline,
      and the day before a grace period ends, if there is one), and after that tells the admins
      who still needs one assigned.
   6. Unclaimed passes: reminder emails 21, 14, 7 and 3 days before the pass's first day,
      then a list for the admins (the team follows up).
   Netlify stops a scheduled function after 30 seconds, so each part has a time budget;
   whatever's left is picked up 10 minutes later. */
import crypto from 'node:crypto';
import { configured, residentExps } from '../lib/airtable.mjs';
import { syncFromAirtable, todayIST } from '../lib/residency.mjs';
import { refreshResidencies, studioProblems } from '../lib/catalog.mjs';
import { refreshSpeakers } from '../lib/speakers.mjs';
import { refreshPeople } from '../lib/people.mjs';
import { refreshPartners } from '../lib/partners.mjs';
import { refreshCoupons } from '../lib/coupons.mjs';
import { refreshNominees, refreshLineup } from '../lib/showcase.mjs';
import { TICKETS, residentSeats, oneStudio, slotsToPick } from '../lib/core.mjs';
import { listKeys, getJSON, setJSON, remove, finalize, queueAlert, loadResidencies, forgetResidencies, afternoonCounts } from '../lib/store.mjs';
import { keys, orderPayments, collect } from '../lib/razorpay.mjs';
import { mailReady, sendAlert, sendPickReminder, sendClaimReminder } from '../lib/notify.mjs';
import { claimLink, daysFor, linkPhone } from '../lib/passes.mjs';
import { markerAge } from '../lib/limit.mjs';
import { refreshHosting } from '../lib/hosting.mjs';
import { countAs } from '../lib/usage.mjs';

countAs('reconcile');   /* its Airtable calls, on usage.html */
export const config = { schedule: '*/10 * * * *' };

var WATCH_AFTER = 15 * 60e3, FORGET_AFTER = 5 * 864e5, STUCK_AFTER = 30 * 60e3;

export default async function () {
  var start = Date.now(), until = function (s) { return Date.now() - start < s * 1000; };
  var done = { finished: 0, found: 0, forgotten: 0, alerts: 0, markers: 0, residencies: 0, reminders: 0, claimReminders: 0 };

  /* 0. the Studio Experiments, from Airtable */
  if (configured()) {
    var fresh = null;
    try { fresh = await refreshResidencies(); } catch (e) { console.error('Live residencies refresh failed: ' + e.message); }
    /* a live residency now runs in different slots (Morning seats / Afternoon seats changed): tell the admins once */
    try {
      var SL = { am: 'mornings only', pm: 'afternoons only', both: 'twice: a morning group and an afternoon group' };
      for (var mv of (fresh && fresh.moved) || []) {
        var mk = 'slotmove/' + mv.n + '/' + mv.from + '-' + mv.to;
        if (await getJSON(mk)) continue;
        await setJSON(mk, 1);
        await queueAlert('MBC residency now runs ' + (mv.to === 'both' ? 'in both slots' : SL[mv.to]), 'No. ' + mv.n + ' ' + mv.name + ' used to run ' + SL[mv.from] + ' and now runs ' + SL[mv.to] +
          (mv.to === 'both' ? ' (' + mv.cap + ' morning seats, ' + mv.cap2 + ' afternoon seats)' : ' (' + mv.cap + ' seats)') +
          '. It changed in Airtable, Live residencies (Morning seats / Afternoon seats). If that was a mistake, fix the numbers there. Anyone already booked into a slot it no longer runs in is not moved automatically: check Residents.');
      }
    } catch (e) { console.error('Slot change check failed: ' + e.message); }
    /* morning and afternoon seats should match: a resident with two Studio Experiments takes one of each */
    try {
      forgetResidencies(); await loadResidencies();
      var seats = residentSeats(), gap = 'seatgap/' + seats.am + '-' + seats.pm;
      if (seats.am !== seats.pm && !(await getJSON(gap))) {
        await setJSON(gap, 1);
        await queueAlert('MBC morning and afternoon seats don\'t match', 'Live residencies have ' + seats.am + ' morning seats and ' + seats.pm + ' afternoon seats. A Resident pass with two Studio Experiments takes one of each, so uneven seats can leave some empty. Resident passes that can be sold: ' + seats.total +
          '. Change Morning seats / Afternoon seats in Airtable, Live residencies, so the two totals match.');
      }
      /* every studio: one morning and one afternoon Studio Experiment, same seats */
      var cat = await getJSON('config/residencies'), probs = studioProblems(cat && cat.list);
      var said = 'studiopair/' + crypto.createHash('sha256').update(probs.join('\n')).digest('hex').slice(0, 16);
      if (probs.length && !(await getJSON(said))) {
        await setJSON(said, 1);
        await queueAlert('MBC studios: morning and afternoon Studio Experiments don\'t pair up', 'Every studio should host one morning and one afternoon Studio Experiment, with the same seats. In Airtable (Live residencies):\n\n- ' +
          probs.join('\n- ') + '\n\nFix Morning seats, Afternoon seats or the studio link. You get this email again only if the list changes.');
      }
    } catch (e) { console.error('Seat check failed: ' + e.message); }
    try { await refreshSpeakers(); } catch (e) { console.error('Live speakers refresh failed: ' + e.message); }
    try { await refreshPeople(); } catch (e) { console.error('People of the Festival refresh failed: ' + e.message); }
    try { await refreshPartners(); } catch (e) { console.error('Live Partners refresh failed: ' + e.message); }
    try { await refreshCoupons(); } catch (e) { console.error('Coupons refresh failed: ' + e.message); }   /* "Times used" in Airtable */
    try { await refreshNominees(); } catch (e) { console.error('Nominees refresh failed: ' + e.message); }
    try { await refreshLineup(); } catch (e) { console.error('Line-up refresh failed: ' + e.message); }
  }

  /* 1. paid orders not finished */
  var todo = await listKeys('todo/');
  for (var i = 0; i < todo.length && until(12); i++) {
    var orderId = todo[i].slice(5), t = (await getJSON(todo[i])) || { since: Date.now() };
    var rec = await getJSON('paid/' + orderId);
    if (!rec) { await remove(todo[i]); continue; }
    if (rec.complete !== false && (!configured() || (rec.airtable && rec.airtable.done))) { await remove(todo[i]); continue; }
    var r = await finalize(orderId, rec.paymentId, rec.confirmedBy || 'reconcile');
    var ok = r.ok && !r.busy && r.record.complete !== false && (!configured() || (r.record.airtable && r.record.airtable.done));
    if (ok) { await remove(todo[i]); done.finished++; continue; }
    if (Date.now() - t.since > STUCK_AFTER && !t.alerted) {
      await queueAlert('MBC order ' + rec.ref + ' is stuck', 'Order ' + rec.ref + ' was paid more than 30 minutes ago but isn\'t finished' +
        (rec.airtable && rec.airtable.done === false ? ': Airtable isn\'t taking it (' + (rec.airtable.error || 'no reason given') + ').' : '.') +
        ' The website keeps trying every 10 minutes.');
      t.alerted = true; await setJSON(todo[i], t);
    }
  }

  /* 2. orders waiting for payment */
  var k = keys(), watch = await listKeys('watch/');
  for (var j = 0; j < watch.length && until(22); j++) {
    var p = watch[j].split('/'), at = +p[1], id = p[2], age = Date.now() - at;
    if (age < WATCH_AFTER) continue;
    if (await getJSON('paid/' + id)) { await remove(watch[j]); continue; }
    if (age > FORGET_AFTER) {
      var pend = await getJSON('pending/' + id);
      if (pend && pend.ref) await remove('ref/' + pend.ref);
      await remove('pending/' + id); await remove(watch[j]); done.forgotten++;
      continue;
    }
    if (!k) continue;
    try {
      var list = await orderPayments(k, id), got = list.filter(function (x) { return x.status === 'captured'; })[0];
      if (!got) {   /* approved but not collected: collect it (our order, its exact amount only) */
        var held = list.filter(function (x) { return x.status === 'authorized'; })[0];
        if (held) { var c = await collect(k, held, await getJSON('pending/' + id)); if (c && c.status === 'captured') got = c; }
      }
      if (got) { var f = await finalize(id, got.id, 'reconcile', { amount: got.amount, currency: got.currency, fee: got.fee }); if (f.ok && !f.busy) { await remove(watch[j]); done.found++; } }
    } catch (e) { console.error('Razorpay check failed for ' + id); }
  }

  /* 5. residencies */
  /* what hosts see on My pass: who signed up for their Studio Experiment (hosting.mjs) */
  if (until(18)) { try { await refreshHosting(function () { return until(22); }); } catch (e) { console.error('Host lists: ' + e.message); } }
  if (configured()) {
    try { var rows = await residentExps(); var sync = await syncFromAirtable(rows, function () { return until(20); }); done.residencies = sync.changed; }
    catch (e) { console.error('Residency sync: ' + e.message); }
  }
  /* once per old order: count its afternoon seats too (Slot "Both" residencies need them) */
  if (until(19)) { try { done.afternoon = await afternoonCounts(function () { return until(21); }); } catch (e) { console.error('Afternoon counts: ' + e.message); } }
  done.reminders = await residencyNotes(until);
  done.claimReminders = await claimNotes(until);
  if (!(await getJSON('meta/phone-index')) && until(24)) {   /* once: passes booked before phone logins existed */
    var all = await listKeys('pass/'), full = true;
    for (var q = 0; q < all.length; q++) {
      if (!until(27)) { full = false; break; }
      var ps = await getJSON(all[q]); if (ps && ps.email && ps.phone) await linkPhone(ps.phone, ps.email);
    }
    if (full) await setJSON('meta/phone-index', { at: new Date().toISOString() });
  }

  /* 3. emails to the admins */
  if (mailReady() || globalThis.__MBC_MAIL) {
    var alerts = await listKeys('alert/');
    for (var a = 0; a < alerts.length && until(27); a++) {
      var m = await getJSON(alerts[a]);
      if (!m) continue;
      try { await sendAlert(m.subject, m.text); await remove(alerts[a]); done.alerts++; }
      catch (e) { console.error('Alert email failed: ' + (e && (e.code || e.name))); break; }
    }
  }

  /* 4. old rate-limit markers */
  var marks = await listKeys('rate/');
  for (var n = 0; n < marks.length && n < 400 && until(29); n++) {
    if (markerAge(marks[n]) > 0) { await remove(marks[n]); done.markers++; }
  }
  console.log('reconcile: ' + JSON.stringify(done));
  return new Response(JSON.stringify(done), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

/* reminders before the deadline, and the admins' list after it (each sent once) */
function addDays(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
function niceDay(d) { var p = d.split('-'); return +p[2] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+p[1] - 1]; }
async function residencyNotes(until) {
  var soft = TICKETS.residency.softBy, by = TICKETS.residency.pickBy, today = todayIST(), sent = 0;
  var waiting = await listKeys('nopick/');
  if (!waiting.length) return 0;
  var grace = today === addDays(by, -1) && today > soft;
  if (today === addDays(soft, -7) || today === addDays(soft, -1) || grace) {
    if (!(mailReady() || globalThis.__MBC_MAIL)) return 0;
    for (var i = 0; i < waiting.length && until(26); i++) {
      var id = waiting[i].slice(7), key = 'reminded/' + today + '/' + id;
      if (await getJSON(key)) continue;
      var p = await getJSON('pass/' + id);
      if (!p || p.void || !slotsToPick(p).length) { await remove(waiting[i]); continue; }
      try { if (p.email) await sendPickReminder(p.email, p.name, niceDay(grace ? by : soft), grace, oneStudio(p)); await setJSON(key, 1); sent++; }
      catch (e) { console.error('Reminder failed: ' + (e && (e.code || e.name))); break; }
    }
  } else if (today > by && !(await getJSON('reminded/admins/' + by))) {
    var names = [];
    for (var j = 0; j < waiting.length && j < 200; j++) {
      var q = await getJSON('pass/' + waiting[j].slice(7));
      if (q && !q.void && slotsToPick(q).length) names.push(q.name + ' (' + q.ref + ', ' + q.id + ')' + (oneStudio(q) ? ': one Studio Experiment only, morning or afternoon' : !q.experiment && !q.experiment2 ? '' : !q.experiment ? ': morning missing' : ': afternoon missing'));
    }
    if (names.length) await queueAlert('MBC: ' + names.length + ' resident' + (names.length === 1 ? '' : 's') + ' need a residency',
      'Picking closed on ' + niceDay(by) + ' (deadline ' + niceDay(soft) + ', plus the grace period). These residents haven\'t picked all their Studio Experiments:\n- ' + names.join('\n- ') +
      '\n\nAssign them in Airtable (Residents → Morning residency / Afternoon residency). The website picks it up within 10 minutes and emails each resident.');
    await setJSON('reminded/admins/' + by, 1);
  }
  return sent;
}

/* passes nobody has claimed: reminders before the pass's first day, then the admins' list.
   Each reminder is sent once (marker reminded/claim/<days>/<id>); a pass booked late just
   gets the reminders still ahead of it. */
function firstDay(p) { return daysFor(p)[0] || ''; }
async function claimNotes(until) {
  var R = TICKETS.claimReminders, today = todayIST(), sent = 0, late = [];
  var steps = R.daysBefore.slice().sort(function (a, b) { return b - a; }), last = steps[steps.length - 1];
  var waiting = await listKeys('unclaimed/');
  var mail = mailReady() || globalThis.__MBC_MAIL;
  for (var i = 0; i < waiting.length && until(27); i++) {
    var id = waiting[i].slice(10), p = await getJSON('pass/' + id);
    if (!p || p.void || p.claimedAt || !p.email) { await remove(waiting[i]); continue; }
    var start = firstDay(p); if (!start) continue;
    var left = Math.round((Date.parse(start) - Date.parse(today)) / 864e5);
    if (left < last) { late.push(p); continue; }   /* past the last reminder: the team follows up */
    var due = steps.filter(function (d) { return d === left; })[0];
    if (!due || !mail) continue;
    var key = 'reminded/claim/' + due + '/' + id;
    if (await getJSON(key)) continue;
    try { await sendClaimReminder(p.email, p.name, claimLink(id), niceDay(start), left); await setJSON(key, 1); sent++; }
    catch (e) { console.error('Claim reminder failed: ' + (e && (e.code || e.name))); break; }
  }
  /* one list per day for the admins once passes are past the last reminder (new ones only) */
  var fresh = [];
  for (var j = 0; j < late.length && j < 300; j++) {
    if (await getJSON('reminded/claim/team/' + late[j].id)) continue;
    fresh.push(late[j]);
  }
  if (fresh.length) {
    await queueAlert('MBC: ' + fresh.length + ' pass' + (fresh.length === 1 ? '' : 'es') + ' still not claimed',
      'These passes were sent reminders ' + steps.join(', ') + ' days before they start and still aren\'t claimed:\n- ' +
      fresh.map(function (p) { return p.name + ' (' + p.ref + ', ' + p.id + ', starts ' + niceDay(firstDay(p)) + ')'; }).join('\n- ') +
      '\n\nTheir email addresses are in Airtable. Please get in touch with them.');
    for (var k = 0; k < fresh.length; k++) await setJSON('reminded/claim/team/' + fresh[k].id, 1);
  }
  return sent;
}
