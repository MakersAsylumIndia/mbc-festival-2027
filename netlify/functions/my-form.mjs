/* One of the logged-in person's own form answers, so the form page can show it and let them
   change it (form-kit.js, ?edit=<reference>).
   GET ?ref=<reference> → { ok, form, ref, data, photos: { <kind>: count sent }, at, edited, closes, open, locked }
   Only for the email the form was sent from (the My pass login); anyone else gets 404.
   open is false once the form has closed or the team has listed the answer (locked says why). */
import { json } from '../lib/core.mjs';
import { secret, readSession } from '../lib/passes.mjs';
import { ownSub, formOpen, lockedWhy } from '../lib/submissions.mjs';
import FORMS from '../../site/forms-config.js';
import { limited } from '../lib/limit.mjs';
import { hostedSub } from '../lib/hosting.mjs';

export default async function (req, context) {
  if (!secret()) return json(503, { ok: false, message: 'Logins aren\'t switched on yet.' });
  var lim = await limited('me', req, context); if (lim) return lim;
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in on My pass with the email you sent this from.' });
  var ref = new URL(req.url).searchParams.get('ref'), a = await ownSub(s.email, ref);
  if (!a) {   /* a host or co-host of the Studio Experiment made from this proposal: read only */
    var h = await hostedSub(s.email, ref);
    if (h) return json(200, { ok: true, form: h.form, ref: h.id, data: h.data || {}, photos: h.expect || {}, at: h.at, edited: h.edited || null,
      closes: FORMS.forms[h.form].closes || null, open: false, locked: 'it’s now a Studio Experiment on the website', shared: true });
  }
  if (!a) return json(404, { ok: false, message: 'We couldn\'t find this answer under your email.' });
  var open = formOpen(a.form), locked = '';
  if (open) {
    try { locked = await lockedWhy(a); }
    catch (e) { console.error('Listed check failed for ' + a.id + ': ' + e.message); return json(502, { ok: false, message: 'We couldn\'t load this just now. Wait a minute and try again.' }); }
  }
  return json(200, { ok: true, form: a.form, ref: a.id, data: a.data || {}, photos: a.expect || {}, at: a.at, edited: a.edited || null,
    closes: FORMS.forms[a.form].closes || null, open: open && !locked, locked: locked || null, cohost: a.email !== String(s.email).toLowerCase() });
}
