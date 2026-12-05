/* The logged-in person's passes (with QR codes) and, for buyers, their orders.
   GET /.netlify/functions/me   → { ok, me } or 401
   GET ?c=<claim token>         → also says whose pass the link is for (masked email),
                                  so the page can offer "send the code" without typing. */
import { json } from '../lib/core.mjs';
import { secret, readSession, readClaim, mask } from '../lib/passes.mjs';
import { getJSON } from '../lib/store.mjs';
import { view } from '../lib/account.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (!secret()) return json(503, { ok: false, live: false, message: 'Logins aren\'t switched on yet.' });
  var lim = await limited('me', req, context); if (lim) return lim;
  var c = new URL(req.url).searchParams.get('c'), link = null;
  if (c) {
    var id = readClaim(c), p = id && await getJSON('pass/' + id);
    link = p && p.email ? { name: p.name.split(' ')[0], masked: mask(p.email), email: p.email } : { invalid: true };
  }
  var s = await readSession(req);
  if (s && link && link.email && link.email !== s.email) s = null;   /* the link is for someone else: log in as them */
  if (link) delete link.email;
  if (!s) return json(401, { ok: false, link: link });
  return json(200, { ok: true, me: await view(s.email, s.team) });
}
