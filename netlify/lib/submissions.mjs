/* Who sent which form, so they can log in (with that email) and see or change their answers
   until the form closes, or until the team lists it (lockedWhy).
   Blobs: apply/<ref> holds each answer (submit-form.mjs writes it: form, email, the cleaned
   answers, photo counts); subs/<email> lists that email's references, newest last. */
import FORMS from '../../site/forms-config.js';
import { getJSON, setJSON, takeLock, dropLock } from './store.mjs';
import { todayIST } from './forms.mjs';
import { configured, listedWhy, FORM_TABLES } from './airtable.mjs';

function key(email) { return 'subs/' + String(email || '').trim().toLowerCase(); }

/* note a new answer under its email (one writer at a time per email) */
export async function addSub(email, ref, form) {
  var l = await takeLock('subslock/' + String(email).toLowerCase(), 10e3, 200);
  try {
    var list = (await getJSON(key(email))) || [];
    if (!list.some(function (s) { return s.ref === ref; })) list.push({ ref: ref, form: form });
    await setJSON(key(email), list);
  } finally { if (l) await dropLock(l); }
}

/* has this email sent any form? (they may then log in, like a pass holder) */
export async function hasSubs(email) { var l = await getJSON(key(email)); return !!(l && l.length); }

/* is the form still open today? */
export function formOpen(form) { var f = FORMS.forms[form]; return !!f && (!f.closes || todayIST() <= f.closes); }

/* one answer, if this email sent it; else null */
export async function ownSub(email, ref) {
  if (!/^[A-Z]{3}-[0-9A-F]{8}$/.test(String(ref || ''))) return null;
  var a = await getJSON('apply/' + ref);
  if (!a || !a.email || a.email !== String(email || '').toLowerCase() || !FORMS.forms[a.form]) return null;
  return a;
}

/* the answer's Airtable rows: its own, and the Space offers row a proposal made (if any) */
export function rowsOf(a) {
  var out = [{ form: a.form, rec: a.recordId }], also = FORM_TABLES[a.form] && FORM_TABLES[a.form].also;
  if (also) Object.keys(FORM_TABLES[also.form].photos || {}).forEach(function (k) {
    var r = a.records && a.records[k];
    if (r && r !== a.recordId && !out.some(function (x) { return x.rec === r; })) out.push({ form: also.form, rec: r });
  });
  return out;
}
/* '' while the person may still change it; else why not (the team has listed it). Throws if
   Airtable can't be asked. */
export async function lockedWhy(a) { return configured() ? listedWhy(rowsOf(a)) : ''; }

/* the list My pass shows: what each answer is, when it was sent / changed, until when it can be changed */
export async function listSubs(email) {
  var list = (await getJSON(key(email))) || [], out = [];
  for (var i = list.length - 1; i >= 0; i--) {
    var a = await getJSON('apply/' + list[i].ref), f = a && FORMS.forms[a.form];
    if (!f) continue;
    var open = formOpen(a.form), locked = '';
    /* listed by the team: shown as SEE ANSWERS (if Airtable can't be asked, the form page asks again) */
    if (open) { try { locked = await lockedWhy(a); } catch (e) { locked = ''; } }
    out.push({ ref: a.id, form: a.form, noun: f.noun, name: f.named ? String((a.data || {})[f.named] || '') : '', at: a.at, edited: a.edited || null,
      closes: f.closes || null, open: open && !locked, locked: locked || null });
  }
  return out;
}
