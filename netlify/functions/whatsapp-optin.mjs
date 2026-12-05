/* The logged-in person turns WhatsApp on or off (their pass, login codes and live
   festival updates). Turning it on sends their QR code there straight away.
   Body: { on: true | false } */
import { json } from '../lib/core.mjs';
import { readSession, getPerson, setPerson } from '../lib/passes.mjs';
import { whatsappReady } from '../lib/notify.mjs';
import { showable, whatsappPasses } from '../lib/account.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('whatsapp-optin', req, context); if (lim) return lim;
  var s = await readSession(req); if (!s) return json(401, { ok: false, message: 'Log in again.' });
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var person = await getPerson(s.email); if (!person) return json(404, { ok: false, message: 'No pass on this email.' });
  person.whatsapp = !!b.on; person.whatsappAt = new Date().toISOString();
  await setPerson(s.email, person);
  var sent = false;
  if (person.whatsapp && whatsappReady()) {
    var own = (await showable(s.email, person)).own;
    if (own.length) { await whatsappPasses(person, own); sent = true; }
  }
  return json(200, { ok: true, on: person.whatsapp, sent: sent, ready: whatsappReady() });
}
