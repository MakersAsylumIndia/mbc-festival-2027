/* Log in, step 2: check the code, set the session cookie, and on the first login
   claim the person's passes (their QR code is emailed). */
import { json } from '../lib/core.mjs';
import { secret, readClaim, checkCode, sessionCookie, isTeam, emailsForPhone } from '../lib/passes.mjs';
import { getJSON } from '../lib/store.mjs';
import { view, claim } from '../lib/account.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  if (!secret()) return json(503, { ok: false, message: 'Logins aren\'t switched on yet.' });
  var lim = await limited('verify-code', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var email = String(b.email || '').trim().toLowerCase();
  if (b.claim) { var id = readClaim(b.claim), p = id && await getJSON('pass/' + id); email = p && p.email ? p.email : ''; }
  else if (!email && b.phone) { var em = await emailsForPhone(String(b.phone)); email = em.length === 1 ? em[0] : ''; if (!email) return json(401, { ok: false, message: 'That code isn\'t right.' }); }
  var code = String(b.code || '').replace(/\D/g, '');
  if (!email || code.length !== 6) return json(400, { ok: false, message: 'Enter all 6 digits.' });

  var r = await checkCode(email, code);
  if (!r.ok) return json(r.busy ? 429 : 401, r);
  await claim(email);
  var me = await view(email, isTeam(email));
  return new Response(JSON.stringify({ ok: true, me: me }), { status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': sessionCookie(email) } });
}
