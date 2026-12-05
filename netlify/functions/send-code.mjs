/* Log in, step 1: email a 6-digit code (and WhatsApp it, if the person opted in).
   Takes { email } or { claim } (the personal link from the pass email).
   Answers the same whether or not the email has a ticket, so nobody can test emails. */
import { json } from '../lib/core.mjs';
import { secret, readClaim, makeCode, mask } from '../lib/passes.mjs';
import { getJSON } from '../lib/store.mjs';
import { mailReady, sendCodeEmail, sendCodeWhatsApp } from '../lib/notify.mjs';
import { limited } from '../lib/limit.mjs';

var EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  if (!secret() || (!mailReady() && !globalThis.__MBC_MAIL)) return json(503, { ok: false, message: 'Logins aren\'t switched on yet. Your pass email has everything you need for now.' });
  var lim = await limited('send-code', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var email = String(b.email || '').trim().toLowerCase(), masked = '';
  if (b.claim) {
    var id = readClaim(b.claim), p = id && await getJSON('pass/' + id);
    if (!p || !p.email) return json(400, { ok: false, message: 'This link isn\'t valid any more. Log in with your email instead.' });
    email = p.email; masked = mask(email);
  }
  if (!EMAIL.test(email)) return json(400, { ok: false, message: 'Enter a valid email, like name@example.com.' });

  var r = await makeCode(email);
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
