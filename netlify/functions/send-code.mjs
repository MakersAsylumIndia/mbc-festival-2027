/* Log in, step 1: send a 6-digit code.
   Takes { email }, { phone } or { claim } (the personal link from the pass email).
   - email: the code is emailed (and WhatsApped, if the person opted in).
   - phone: the code goes to that number on WhatsApp, if it's the phone on a pass. A
     number on more than one person's pass can't log in by phone (we wouldn't know
     whose account to open): they use their email.
   Answers the same whether or not the email or phone has a ticket, so nobody can test them.
   { email, draft: true } (Save draft on a form): the code goes to any email, since someone
   saving their first draft has nothing on the site yet. */
import { json } from '../lib/core.mjs';
import { secret, readClaim, makeCode, mask, emailsForPhone } from '../lib/passes.mjs';
import { telKey } from '../lib/core.mjs';
import { getJSON } from '../lib/store.mjs';
import { mailReady, whatsappReady, sendCodeEmail, sendCodeWhatsApp } from '../lib/notify.mjs';
import { limited } from '../lib/limit.mjs';

var EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  if (!secret() || (!mailReady() && !globalThis.__MBC_MAIL)) return json(503, { ok: false, message: 'Logins aren\'t switched on yet. Your pass email has everything you need for now.' });
  var lim = await limited('send-code', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  if (b.phone !== undefined && !b.email && !b.claim) return byPhone(String(b.phone));
  var email = String(b.email || '').trim().toLowerCase(), masked = '';
  if (b.claim) {
    var id = readClaim(b.claim), p = id && await getJSON('pass/' + id);
    if (!p || !p.email) return json(400, { ok: false, message: 'This link isn\'t valid any more. Log in with your email instead.' });
    email = p.email; masked = mask(email);
  }
  if (!EMAIL.test(email)) return json(400, { ok: false, message: 'Enter a valid email, like name@example.com.' });

  var r = await makeCode(email, b.draft === true && !b.claim);
  if (r.wait) return json(429, { ok: false, wait: r.wait, message: r.wait > 60 ? 'Too many codes asked for. Try again in an hour.' : 'Wait a few seconds before asking for another code.' });
  var phone = false;
  if (r.code) {
    try { await sendCodeEmail(email, r.code); }
    catch (e) { console.error('Code email failed: ' + (e && (e.code || e.name))); return json(502, { ok: false, message: 'We couldn\'t send the email just now. Try again in a minute.' }); }
    if (r.person && r.person.whatsapp && r.person.phone) {
      try { phone = await sendCodeWhatsApp(r.person.phone, r.code); } catch (e) { console.error('Code WhatsApp failed: ' + (e && e.name)); }
    }
  }
  return json(200, { ok: true, masked: masked, whatsapp: phone });
}

async function byPhone(phone) {
  if (!telKey(phone)) return json(400, { ok: false, message: 'Enter the phone number on your pass, like +91 98765 43210.' });
  if (!whatsappReady()) return json(503, { ok: false, message: 'Logging in with a phone number isn\'t switched on yet. Use your email instead.' });
  var emails = await emailsForPhone(phone);
  if (emails.length === 1) {
    var r = await makeCode(emails[0]);
    if (r.wait) return json(429, { ok: false, wait: r.wait, message: r.wait > 60 ? 'Too many codes asked for. Try again in an hour.' : 'Wait a few seconds before asking for another code.' });
    if (r.code) {
      try { await sendCodeWhatsApp(phone, r.code); }
      catch (e) { console.error('Code WhatsApp failed: ' + (e && e.name)); return json(502, { ok: false, message: 'We couldn\'t send the WhatsApp message just now. Try again in a minute, or use your email.' }); }
    }
  }
  return json(200, { ok: true, phone: true });
}
