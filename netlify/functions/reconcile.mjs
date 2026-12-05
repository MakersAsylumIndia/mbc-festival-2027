/* Runs by itself every 10 minutes (a Netlify scheduled function; it has no web address).
   1. Finishes paid orders that stopped half way (passes, counts, Airtable).
   2. Asks Razorpay about orders nobody confirmed (the browser closed and the webhook
      was missed): a payment Razorpay collected is ticketed. Unpaid orders are deleted
      after 5 days, with their names and contact details.
   3. Emails the admins (MBC_ADMIN): orders that need a check, cancellations, refunds,
      and anything still stuck after 30 minutes.
   4. Clears old rate-limit markers.
   Netlify stops a scheduled function after 30 seconds, so each part has a time budget;
   whatever's left is picked up 10 minutes later. */
import { configured } from '../lib/airtable.mjs';
import { listKeys, getJSON, setJSON, remove, finalize, queueAlert } from '../lib/store.mjs';
import { keys, orderPayments } from '../lib/razorpay.mjs';
import { mailReady, sendAlert } from '../lib/notify.mjs';
import { markerAge } from '../lib/limit.mjs';

export const config = { schedule: '*/10 * * * *' };

var WATCH_AFTER = 15 * 60e3, FORGET_AFTER = 5 * 864e5, STUCK_AFTER = 30 * 60e3;

export default async function () {
  var start = Date.now(), until = function (s) { return Date.now() - start < s * 1000; };
  var done = { finished: 0, found: 0, forgotten: 0, alerts: 0, markers: 0 };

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
      var got = (await orderPayments(k, id)).filter(function (x) { return x.status === 'captured'; })[0];
      if (got) { var f = await finalize(id, got.id, 'reconcile', { amount: got.amount, currency: got.currency }); if (f.ok && !f.busy) { await remove(watch[j]); done.found++; } }
    } catch (e) { console.error('Razorpay check failed for ' + id); }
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
