/* The buyer fixes the email or phone on a ticket in their order (e.g. a typo).
   Names and dates of birth never change: passes aren't transferable.
   Body: { order: <order id>, kind: 'resident' | 'day', i: <index>, email, phone } */
import { json, emailKey, phoneKey } from '../lib/core.mjs';
import { readSession, movePass, linkPhone } from '../lib/passes.mjs';
import { getJSON, setJSON, remove } from '../lib/store.mjs';
import { getPerson } from '../lib/passes.mjs';
import { sendChangeEmail } from '../lib/notify.mjs';
import { pushContact } from '../lib/airtable.mjs';
import { limited } from '../lib/limit.mjs';

var EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('update-ticket', req, context); if (lim) return lim;
  var s = await readSession(req); if (!s) return json(401, { ok: false, message: 'Log in again.' });
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var person = await getPerson(s.email), orderId = String(b.order || '');
  if (!person || person.buyerOf.indexOf(orderId) < 0) return json(403, { ok: false, message: 'Only the person who booked can change this.' });
  var rec = await getJSON('paid/' + orderId); if (!rec) return json(404, { ok: false, message: 'Order not found.' });
  if (rec.status === 'cancelled') return json(409, { ok: false, message: 'This order was cancelled, so its tickets can\'t be changed.' });
  var list = b.kind === 'day' ? rec.dayPasses : b.kind === 'resident' ? rec.residents : null, t = list && list[+b.i];
  if (!t) return json(404, { ok: false, message: 'Ticket not found.' });
  if (t.cancelled) return json(409, { ok: false, message: 'This ticket was cancelled, so it can\'t be changed.' });

  var email = String(b.email || '').trim().toLowerCase(), phone = String(b.phone || '').trim().slice(0, 24);
  if (!EMAIL.test(email)) return json(422, { ok: false, message: 'Enter a valid email, like name@example.com.' });
  if (!/^\+\d{1,4}[\d\s-]{6,16}$/.test(phone)) return json(422, { ok: false, message: 'Enter the phone with its country code, like +91 98765 43210.' });
  var oldE = emailKey(t.email), oldP = phoneKey(t.phone), newE = emailKey(email), newP = phoneKey(phone);
  if (newE !== oldE && await getJSON('contact/' + newE)) return json(409, { ok: false, message: 'That email already has an MBC 2027 pass. Each pass holder needs their own.' });
  if (newP !== oldP && await getJSON('contact/' + newP)) return json(409, { ok: false, message: 'That phone number already has an MBC 2027 pass. Each pass holder needs their own.' });

  var before = t.email;
  t.email = email; t.phone = phone; await setJSON('paid/' + orderId, rec);
  if (newE !== oldE) { await remove('contact/' + oldE); await setJSON('contact/' + newE, { ref: rec.ref }); }
  if (newP !== oldP) { if (oldP) await remove('contact/' + oldP); await setJSON('contact/' + newP, { ref: rec.ref }); }
  var p = t.pass && await getJSON('pass/' + t.pass);
  if (p) {
    p.email = email; p.phone = phone;
    await linkPhone(phone, email);   /* so the new number can log in */
    if (email !== before) { p.claimedAt = null; await movePass(p.id, before, email, phone); }   /* the new address claims it afresh */
    await setJSON('pass/' + p.id, p);
    try { await pushContact(p); } catch (e) { console.error('Airtable contact update failed: ' + e.message); }   /* no personal data in it (see airtable.mjs) */
  }
  var what = 'The contact details on ' + t.name + '\'s MBC 2027 pass (order ' + rec.ref + ') were changed by the person who booked it.';
  try {
    await sendChangeEmail(before, what + (email !== before ? ' The pass now belongs to a different email address.' : ''));
    if (email !== before) await sendChangeEmail(email, what + ' Log in at the MBC website with this email to get the QR code.');
  } catch (e) { console.error('Change email failed: ' + (e && (e.code || e.name))); }
  return json(200, { ok: true });
}
