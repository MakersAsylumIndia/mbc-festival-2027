/* Every form on the site except tickets: apply.html (Studio Experiment proposals), host.html
   (studio offers), nominate.html, speak.html, volunteer.html, partner.html.
   POST ?form=apply|host|nominate|speak|volunteer|partner
   body: { <answers by k>, photos: { <kind>: count }, consent: true, website: '' }
   → { ok, id, upload: { exp, sig } | null }
   The questions and the rules for them are in site/forms-config.js (the page uses the same
   file, so both check alike). The answers become a row in the form's Airtable table (status
   New; FORM_TABLES in airtable.mjs) and a copy is kept in Netlify Blobs (apply/<id>). A
   proposal whose host has a space also makes a row in Space offers, with the same reference,
   linked to the proposal; the space photos go into that row. Photos,
   if the form has any, follow one call each to apply-photo.mjs with the signature returned
   here (good for 3 hours, this answer only). The person gets a thank-you email.
   Nothing here is shown on the website. `website` is a field people never see: a bot that
   fills it in gets a polite "thanks" and nothing is saved. */
import crypto from 'node:crypto';
import FORMS from '../../site/forms-config.js';
import { json } from '../lib/core.mjs';
import { setJSON } from '../lib/store.mjs';
import { secret } from '../lib/passes.mjs';
import { configured, pushForm, FORM_TABLES } from '../lib/airtable.mjs';
import { sendFormEmail, mailReady } from '../lib/notify.mjs';
import { limited } from '../lib/limit.mjs';
import { uploadSig, todayIST } from '../lib/forms.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var key = new URL(req.url).searchParams.get('form') || '', f = Object.prototype.hasOwnProperty.call(FORMS.forms, key) ? FORMS.forms[key] : null;
  if (!f) return json(404, { ok: false, message: 'Unknown form.' });
  var lim = await limited('submit-form', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'That didn\'t arrive properly. Try again.' }); }
  if (f.closes && todayIST() > f.closes) return json(409, { ok: false, message: 'This form closed on ' + f.closes + '.' });
  var ref = f.ref + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  if (b && b.website) return json(200, { ok: true, id: ref, upload: null });   /* a bot */
  if (!secret() || !configured()) return json(503, { ok: false, message: 'This form isn\'t switched on yet. Email us instead.' });

  var c = FORMS.check(key, b || {});
  if (c.errors.length) return json(422, { ok: false, errors: c.errors, message: c.errors[0] });
  var count = 0; Object.keys(c.photos).forEach(function (k) { count += c.photos[k]; });
  var at = new Date().toISOString(), X = FORM_TABLES[key], recordId, records = {};
  try {
    recordId = await pushForm(key, ref, at, c.data, c.photos);
    Object.keys(X.photos || {}).forEach(function (k) { records[k] = recordId; });
    /* a second, linked row in another table (a proposal's space → Space offers) */
    var also = X.also;
    if (also && also.when.in.indexOf(c.data[also.when.k]) >= 0) {
      var d2 = Object.assign({}, c.data, also.fixed), extra = {};
      Object.keys(also.as).forEach(function (k) { d2[k] = c.data[also.as[k]]; });
      extra[also.link] = [recordId];
      var r2 = await pushForm(also.form, ref, at, d2, c.photos, extra);
      Object.keys(FORM_TABLES[also.form].photos || {}).forEach(function (k) { records[k] = r2; });
    }
  } catch (e) {
    console.error('Airtable ' + key + ' form failed: ' + e.message);
    return json(503, { ok: false, message: 'We couldn\'t save that just now. Wait a minute and press Send again; nothing you typed is lost.' });
  }
  var got = {}; Object.keys(c.photos).forEach(function (k) { got[k] = 0; });
  await setJSON('apply/' + ref, { id: ref, form: key, at: at, recordId: recordId, records: records, expect: c.photos, got: got });
  var email = c.data.email, name = String(c.data[f.greet] || '').split(' ')[0];
  if (email && (mailReady() || globalThis.__MBC_MAIL)) {
    try { await sendFormEmail(email, name, f.email, c.data, ref); } catch (e) { console.error('Form email failed for ' + ref); }
  }
  if (!count) return json(200, { ok: true, id: ref, upload: null });
  var exp = Date.now() + 3 * 3600e3;
  return json(200, { ok: true, id: ref, upload: { exp: exp, sig: uploadSig(ref, exp) } });
}
