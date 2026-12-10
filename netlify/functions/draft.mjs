/* Drafts of the website's forms (drafts.mjs): save half-done answers, come back later.
   Logged in only (the My pass login: email + 6-digit code; the form page can log in too).
   GET    ?id=<draft>                         → { ok, id, form, data, at, closes, open }
   GET    ?form=<key>                         → { ok, drafts: [ { id, name, at, ... } ] }  (this form's)
   POST   { form, id?, data }                 → { ok, id, at, email }   (no id: a new draft)
          data.email must be filled in (422) and be the logged-in email (403, other: true)
   DELETE ?id=<draft>                         → { ok }
   Someone else's draft, or one that's gone: 404. */
import { json } from '../lib/core.mjs';
import { secret, readSession } from '../lib/passes.mjs';
import { limited } from '../lib/limit.mjs';
import { getDraft, saveDraft, deleteDraft, isDraftId, listDrafts } from '../lib/drafts.mjs';
import { formOpen } from '../lib/submissions.mjs';
import FORMS from '../../site/forms-config.js';

export default async function (req, context) {
  if (!secret()) return json(503, { ok: false, message: 'Drafts aren\'t switched on yet.' });
  var lim = await limited('draft', req, context); if (lim) return lim;
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, login: true, message: 'Log in with your email to save and open drafts.' });
  var q = new URL(req.url).searchParams, id = q.get('id') || '';

  if (req.method === 'GET' && !id) {
    var mine = (await listDrafts(s.email)).filter(function (x) { return x.form === q.get('form'); });
    return json(200, { ok: true, drafts: mine });
  }
  if (req.method === 'GET') {
    var d = await getDraft(s.email, id);
    if (!d) return json(404, { ok: false, message: 'We couldn\'t find this draft under your email. It may have been sent or deleted.' });
    return json(200, { ok: true, id: d.id, form: d.form, data: d.data || {}, at: d.at, closes: FORMS.forms[d.form].closes || null, open: formOpen(d.form) });
  }
  if (req.method === 'DELETE') {
    if (!isDraftId(id)) return json(400, { ok: false, message: 'Which draft?' });
    await deleteDraft(s.email, id);   /* already gone is fine */
    return json(200, { ok: true });
  }
  if (req.method !== 'POST') return json(405, { message: 'Use GET, POST or DELETE.' });
  var b; try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'That didn\'t arrive properly. Try again.' }); }
  b = b && typeof b === 'object' ? b : {};
  var form = String(b.form || '');
  if (!Object.prototype.hasOwnProperty.call(FORMS.forms, form)) return json(404, { ok: false, message: 'Unknown form.' });
  if (b.id && !isDraftId(b.id)) return json(400, { ok: false, message: 'Which draft?' });
  var r = await saveDraft(s.email, form, b.id || '', b.data);
  if (!r.ok) return json(r.status, { ok: false, other: !!r.other, message: r.message });
  return json(200, { ok: true, id: r.id, at: r.at, email: s.email });
}
