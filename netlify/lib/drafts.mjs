/* Drafts: a form someone started but isn't ready to send. Saved on the server under the
   email they logged in with, so they can come back from any device (My pass lists them),
   finish it and send it. A draft isn't checked like a sent form (that's the point: half
   the answers are fine); it's only cleaned so it stays small. Photos aren't kept in a
   draft (they're added before sending). The form's own Email must be filled in and be the
   email they're logged in with: the draft, the login and the sent form all use one email.
   Drafts stay here only: nothing goes to Airtable until the form is sent (submit-form.mjs).
   Blobs: draft/<id> holds one draft { id, form, email, data, at, created };
   drafts/<email> lists that email's drafts { id, form }, newest last. */
import crypto from 'node:crypto';
import FORMS from '../../site/forms-config.js';
import { getJSON, setJSON, remove, takeLock, dropLock } from './store.mjs';
import { formOpen } from './submissions.mjs';

export var MAX_DRAFTS = 20;           /* per email */
var MAX_BYTES = 64 * 1024;            /* one draft's answers, as JSON */
var ID = /^[a-f0-9]{16}$/;

function key(email) { return 'drafts/' + String(email || '').trim().toLowerCase(); }
export function isDraftId(id) { return ID.test(String(id || '')); }

/* keep only the form's own questions, as plain text, lists and small objects */
function tidy(v, depth) {
  if (typeof v === 'string') return v.slice(0, 5000);
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v;
  if (depth > 3 || v == null) return null;
  if (Array.isArray(v)) return v.slice(0, 30).map(function (x) { return tidy(x, depth + 1); }).filter(function (x) { return x != null; });
  if (typeof v === 'object') {
    var o = {};
    Object.keys(v).slice(0, 20).forEach(function (k) { if (/^[A-Za-z][A-Za-z0-9]{0,30}$/.test(k)) { var x = tidy(v[k], depth + 1); if (x != null) o[k] = x; } });
    return o;
  }
  return null;
}
export function cleanDraft(form, data) {
  var f = FORMS.forms[form], out = {};
  if (!f || !data || typeof data !== 'object') return out;
  FORMS.fields(f).forEach(function (x) {
    if (x.t === 'photos' || x.t === 'info' || x.t === 'budget' || !x.k) return;
    if (!Object.prototype.hasOwnProperty.call(data, x.k)) return;
    var v = tidy(data[x.k], 0); if (v != null) out[x.k] = v;
  });
  return out;
}
/* a short name for the list on My pass: the title (or whatever names it), else the person's name */
function titleOf(f, d) { return String((f.named && d[f.named]) || d[f.greet] || '').slice(0, 120); }

export async function getDraft(email, id) {
  if (!isDraftId(id)) return null;
  var d = await getJSON('draft/' + id);
  return d && d.email === String(email || '').trim().toLowerCase() ? d : null;
}

/* save (new when id is empty); returns { ok, id, at } or { ok:false, status, message } */
export async function saveDraft(email, form, id, data) {
  email = String(email || '').trim().toLowerCase();
  if (!FORMS.forms[form]) return { ok: false, status: 404, message: 'Unknown form.' };
  if (!formOpen(form)) return { ok: false, status: 409, message: 'This form has closed, so drafts can\'t be saved any more.' };
  var clean = cleanDraft(form, data), typed = String(clean.email || '').trim().toLowerCase();
  if (!typed) return { ok: false, status: 422, message: 'Fill in your email in the form first: the draft is saved under it.' };
  if (typed !== email) return { ok: false, status: 403, other: true, message: 'The email in the form isn\'t the one you\'re logged in with. Confirm the email in the form to save the draft under it.' };
  clean.email = typed;
  if (JSON.stringify(clean).length > MAX_BYTES) return { ok: false, status: 413, message: 'This draft is too long to save. Shorten the longest answers and try again.' };
  var l = await takeLock('draftslock/' + email, 10e3, 200);
  try {
    var list = (await getJSON(key(email))) || [], at = new Date().toISOString(), old = null;
    if (id) {
      old = await getDraft(email, id);
      if (!old || old.form !== form) return { ok: false, status: 404, message: 'We couldn\'t find this draft under your email. It may have been sent or deleted.' };
    } else {
      if (list.length >= MAX_DRAFTS) return { ok: false, status: 409, message: 'You have ' + MAX_DRAFTS + ' drafts already. Send or delete one on My pass first.' };
      id = crypto.randomBytes(8).toString('hex');
      list.push({ id: id, form: form });
      await setJSON(key(email), list);
    }
    await setJSON('draft/' + id, { id: id, form: form, email: email, data: clean, at: at, created: old ? old.created : at });
    return { ok: true, id: id, at: at };
  } finally { if (l) await dropLock(l); }
}

export async function deleteDraft(email, id) {
  email = String(email || '').trim().toLowerCase();
  var d = await getDraft(email, id); if (!d) return false;
  var l = await takeLock('draftslock/' + email, 10e3, 200);
  try {
    var list = ((await getJSON(key(email))) || []).filter(function (x) { return x.id !== id; });
    await setJSON(key(email), list);
    await remove('draft/' + id);
  } finally { if (l) await dropLock(l); }
  return true;
}

/* has this email saved a draft? (they may then log in, like someone who sent a form) */
export async function hasDrafts(email) { var l = await getJSON(key(email)); return !!(l && l.length); }

/* the list My pass shows, newest first */
export async function listDrafts(email) {
  var list = (await getJSON(key(email))) || [], out = [];
  for (var i = list.length - 1; i >= 0; i--) {
    var d = await getJSON('draft/' + list[i].id), f = d && FORMS.forms[d.form];
    if (!f) continue;
    out.push({ id: d.id, form: d.form, noun: f.noun, name: titleOf(f, d.data || {}), at: d.at, created: d.created, closes: f.closes || null, open: formOpen(d.form) });
  }
  return out;
}
