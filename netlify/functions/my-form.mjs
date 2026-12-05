/* One of the logged-in person's own form answers, so the form page can show it and let them
   change it (form-kit.js, ?edit=<reference>).
   GET ?ref=<reference> → { ok, form, ref, data, photos: { <kind>: count sent }, at, edited, closes, open }
   Only for the email the form was sent from (the My pass login); anyone else gets 404. */
import { json } from '../lib/core.mjs';
import { secret, readSession } from '../lib/passes.mjs';
import { ownSub, formOpen } from '../lib/submissions.mjs';
import FORMS from '../../site/forms-config.js';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (!secret()) return json(503, { ok: false, message: 'Logins aren\'t switched on yet.' });
  var lim = await limited('me', req, context); if (lim) return lim;
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in on My pass with the email you sent this from.' });
  var a = await ownSub(s.email, new URL(req.url).searchParams.get('ref'));
  if (!a) return json(404, { ok: false, message: 'We couldn\'t find this answer under your email.' });
  return json(200, { ok: true, form: a.form, ref: a.id, data: a.data || {}, photos: a.expect || {}, at: a.at, edited: a.edited || null,
    closes: FORMS.forms[a.form].closes || null, open: formOpen(a.form) });
}
