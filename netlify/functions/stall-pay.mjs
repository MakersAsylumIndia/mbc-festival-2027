/* The Maker Market pay page (stall.html), from the link in the "stall approved" email.
   GET  ?ref=MKT-…&t=…                 → { ok, ref, stallName, name, days, fee, stage: due | paid | closed }
   POST { ref, t, action: 'order' }    → a Razorpay order for the fee (only while the stall is Approved)
   POST { action: 'verify', razorpay_order_id, razorpay_payment_id, razorpay_signature }
                                       → 200 paid / 202 still being collected / 402 didn't go through
   How the whole thing works: lib/stalls.mjs. */
import { json, hmac, sameSig } from '../lib/core.mjs';
import { setJSON } from '../lib/store.mjs';
import { keys, createOrder } from '../lib/razorpay.mjs';
import { limited } from '../lib/limit.mjs';
import { configured, stallByRef } from '../lib/airtable.mjs';
import { goodToken, stallFee, stage, finishStall } from '../lib/stalls.mjs';
import { fbToken } from '../lib/feedback.mjs';

export default async function (req, context) {
  var lim = await limited('stall-pay', req, context); if (lim) return lim;
  if (!configured()) return json(503, { ok: false, message: 'Stall payments aren’t set up yet.' });

  if (req.method === 'GET') {
    var u = new URL(req.url), ref = u.searchParams.get('ref') || '';
    if (!goodToken(ref, u.searchParams.get('t'))) return json(404, { ok: false, message: 'This pay link isn’t right. Use the link in your email, or write to us.' });
    var s; try { s = await stallByRef(ref); } catch (e) { return json(503, { ok: false, message: 'We couldn’t look up your stall just now. Try again in a minute.' }); }
    if (!s) return json(404, { ok: false, message: 'We couldn’t find this stall. Write to us.' });
    return json(200, { ok: true, ref: s.ref, stallName: s.stallName, name: s.name, days: s.days, fee: stallFee(s.days), stage: stage(s) });
  }
  if (req.method !== 'POST') return json(405, { message: 'Use GET or POST.' });
  var b; try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'Bad request.' }); }
  var k = keys(); if (!k) return json(503, { ok: false, message: 'Payments aren’t set up yet.' });

  if (b.action === 'order') {
    if (!goodToken(b.ref, b.t)) return json(404, { ok: false, message: 'This pay link isn’t right. Use the link in your email.' });
    var st; try { st = await stallByRef(b.ref); } catch (e) { return json(503, { ok: false, message: 'We couldn’t look up your stall just now. Try again in a minute.' }); }
    if (!st) return json(404, { ok: false, message: 'We couldn’t find this stall. Write to us.' });
    if (stage(st) === 'paid') return json(409, { ok: false, paid: true, message: 'This stall is already paid for.' });
    if (stage(st) !== 'due') return json(409, { ok: false, message: 'This stall isn’t open for payment. Write to us.' });
    var fee = stallFee(st.days), o;
    try { o = await createOrder(k, fee, st.ref, { kind: 'stall', ref: st.ref }); }
    catch (e) { return json(502, { ok: false, message: 'Razorpay didn’t start the payment. Try again in a minute.' }); }
    await setJSON('stallorder/' + o.id, { orderId: o.id, ref: st.ref, total: fee, at: new Date().toISOString() });
    return json(200, { ok: true, keyId: k.id, orderId: o.id, amount: Math.round(fee * 100), ref: st.ref, stallName: st.stallName,
      prefill: { name: st.name, email: st.email, contact: String(st.phone || '').replace(/[^\d+]/g, '') } });
  }

  if (b.action === 'verify') {
    var orderId = String(b.razorpay_order_id || ''), paymentId = String(b.razorpay_payment_id || ''), sig = String(b.razorpay_signature || '');
    if (!orderId || !paymentId || !sameSig(hmac(k.secret, orderId + '|' + paymentId), sig)) return json(400, { ok: false, message: 'We couldn’t confirm this payment.' });
    var r;
    for (var i = 0; i < 3; i++) {
      if (i) await new Promise(function (ok) { setTimeout(ok, globalThis.__MBC_PAY_WAIT != null ? globalThis.__MBC_PAY_WAIT : 1500); });
      try { r = await finishStall(orderId, paymentId, 'browser'); }
      catch (e) { console.error('Stall payment failed for ' + orderId + ': ' + e.message); r = { ok: false, error: true }; }
      if (r.ok || r.unknown || r.failed) break;
    }
    if (r.ok) {
      var who = null; try { who = await stallByRef(r.ref); } catch (e) {}   /* for feedback "with name"; anonymous works without it */
      return json(200, { ok: true, ref: r.ref, email: (who && who.email) || '', fb: fbToken('stall', r.ref, who && who.name, who && who.email) });
    }
    if (r.unknown) return json(404, { ok: false, message: 'We don’t know this payment. Write to us with your payment ID.' });
    if (r.failed) return json(402, { ok: false, message: 'This payment didn’t go through. You haven’t been charged.' });
    return json(202, { ok: false, waiting: true, message: 'Your payment is being confirmed.' });
  }
  return json(400, { ok: false, message: 'Bad request.' });
}
