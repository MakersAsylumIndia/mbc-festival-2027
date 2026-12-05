/* Every form on the site except tickets: apply.html (Studio Experiment proposals), host.html
   (studio offers), nominate.html, speak.html, volunteer.html, partner.html.
   POST ?form=apply|host|nominate|speak|volunteer|partner
   body: { <answers by k>, photos: { <kind>: count }, consent: true, website: '' }
   → { ok, id, upload: { exp, sig } | null }
   The questions and the rules for them are in site/forms-config.js (the page uses the same
   file, so both check alike). The answers become a row in the form's Airtable table (status
   New; FORM_TABLES in airtable.mjs) and a copy is kept in Netlify Blobs (apply/<id>, with the
   email, so the person can log in and see it; submissions.mjs). A proposal whose host has a
   space also makes a row in Space offers, with the same reference, linked to the proposal; the
   space photos go into that row. Photos, if the form has any, follow one call each to
   apply-photo.mjs with the signature returned here (good for 3 hours, this answer only). The
   person gets a thank-you email.
   `website` is a field people never see: a bot that fills it in gets a polite "thanks" and
   nothing is saved.

   Changing answers: POST ?form=<key>&edit=<reference>, logged in (My pass) with the email the
   form was sent from, while the form is open. The email can't change; photos already sent stay
   (photos.<kind> is the new total, so more can be added, never fewer). The Airtable row gets
   the new answers and the time in Edited. */
import crypto from 'node:crypto';
import FORMS from '../../site/forms-config.js';
import { json } from '../lib/core.mjs';
import { setJSON } from '../lib/store.mjs';
import { secret, readSession } from '../lib/passes.mjs';
import { configured, pushForm, FORM_TABLES } from '../lib/airtable.mjs';
import { sendFormEmail, mailReady } from '../lib/notify.mjs';
import { limited } from '../lib/limit.mjs';
import { uploadSig, todayIST } from '../lib/forms.mjs';
import { addSub, ownSub } from '../lib/submissions.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var q = new URL(req.url).searchParams, key = q.get('form') || '', f = Object.prototype.hasOwnProperty.call(FORMS.forms, key) ? FORMS.forms[key] : null;
  if (!f) return json(404, { ok: false, message: 'Unknown form.' });
  var lim = await limited('submit-form', req, context); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'That didn\'t arrive properly. Try again.' }); }
  b = b && typeof b === 'object' ? b : {};
  if (f.closes && todayIST() > f.closes) return json(409, { ok: false, message: 'This form closed on ' + f.closes + '. Answers can\'t be sent or changed any more.' });
  if (q.get('edit')) return edit(req, key, f, String(q.get('edit')), b);
  var ref = f.ref + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  if (b.website) return json(200, { ok: true, id: ref, upload: null });   /* a bot */
  if (!secret() || !configured()) return json(503, { ok: false, message: 'This form isn\'t switched on yet. Email us instead.' });

  var c = FORMS.check(key, b);
  if (c.errors.length) return json(422, { ok: false, errors: c.errors, message: c.errors[0] });
  var count = 0; Object.keys(c.photos).forEach(function (k) { count += c.photos[k]; });
  var at = new Date().toISOString(), records = {}, recordId;
  try { recordId = await save(key, ref, at, c, records, null); }
  catch (e) {
    console.error('Airtable ' + key + ' form failed: ' + e.message);
    return json(503, { ok: false, message: 'We couldn\'t save that just now. Wait a minute and press Send again; nothing you typed is lost.' });
  }
  var got = {}; Object.keys(c.photos).forEach(function (k) { got[k] = 0; });
  var email = c.data.email;
  await setJSON('apply/' + ref, { id: ref, form: key, at: at, email: email, data: c.data, recordId: recordId, records: records, expect: c.photos, got: got });
  if (email) { try { await addSub(email, ref, key); } catch (e) { console.error('Submission list failed for ' + ref); } }
  var name = String(c.data[f.greet] || '').split(' ')[0];
  if (email && (mailReady() || globalThis.__MBC_MAIL)) {
    try { await sendFormEmail(email, name, f.email, c.data, ref, f.closes); } catch (e) { console.error('Form email failed for ' + ref); }
  }
  return json(200, { ok: true, id: ref, upload: count ? sig(ref) : null });
}

function sig(ref) { var exp = Date.now() + 3 * 3600e3; return { exp: exp, sig: uploadSig(ref, exp) }; }

/* the row (and, for a proposal with a space, the linked Space offers row); returns the main row's id */
async function save(key, ref, at, c, records, edited, a) {
  var X = FORM_TABLES[key];
  var recordId = await pushForm(key, ref, at, c.data, c.photos, null, edited);
  Object.keys(X.photos || {}).forEach(function (k) { records[k] = recordId; });
  var also = X.also;
  if (also && also.when.in.indexOf(c.data[also.when.k]) >= 0) {
    var d2 = Object.assign({}, c.data, also.fixed), extra = {};
    Object.keys(also.as).forEach(function (k) { d2[k] = c.data[also.as[k]]; });
    extra[also.link] = [recordId];
    /* a space first added while editing is a new row: give it a status and time like any other */
    var fresh = edited && !(a && a.records && Object.keys(FORM_TABLES[also.form].photos || {}).some(function (k) { return a.records[k] && a.records[k] !== a.recordId; }));
    var r2 = await pushForm(also.form, ref, at, d2, c.photos, extra, fresh ? null : edited);
    Object.keys(FORM_TABLES[also.form].photos || {}).forEach(function (k) { records[k] = r2; });
  }
  return recordId;
}

async function edit(req, key, f, ref, b) {
  if (!secret() || !configured()) return json(503, { ok: false, message: 'Changing answers isn\'t switched on yet. Email us instead.' });
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in on My pass with the email you sent this from, then try again.' });
  var a = await ownSub(s.email, ref);
  if (!a || a.form !== key) return json(404, { ok: false, message: 'We couldn\'t find this answer under your email.' });
  /* the email stays; photos already sent can't be taken back */
  b.email = a.email;
  var ph = b.photos && typeof b.photos === 'object' ? b.photos : {}, had = a.expect || {};
  b.photos = {}; Object.keys(Object.assign({}, had, ph)).forEach(function (k) { b.photos[k] = Math.max(+ph[k] || 0, had[k] || 0); });
  var c = FORMS.check(key, b), added = 0;
  Object.keys(c.photos).forEach(function (k) { added += Math.max(0, c.photos[k] - (had[k] || 0)); });
  if (c.errors.length) return json(422, { ok: false, errors: c.errors, message: c.errors[0] });
  var at = new Date().toISOString(), records = Object.assign({}, a.records || {});
  try { await save(key, ref, a.at, c, records, at, a); }
  catch (e) {
    console.error('Airtable ' + key + ' edit failed: ' + e.message);
    return json(503, { ok: false, message: 'We couldn\'t save your changes just now. Wait a minute and press Save again.' });
  }
  var got = Object.assign({}, a.got || {}); Object.keys(c.photos).forEach(function (k) { if (got[k] == null) got[k] = 0; });
  await setJSON('apply/' + ref, Object.assign({}, a, { data: c.data, edited: at, records: records, expect: c.photos, got: got }));
  return json(200, { ok: true, id: ref, edited: at, upload: added ? sig(ref) : null });
}
