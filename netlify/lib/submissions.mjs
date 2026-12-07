/* Who sent which form, so they can log in (with that email) and see or change their answers
   until the form closes, or until the team lists it (lockedWhy).
   Blobs: apply/<ref> holds each answer (submit-form.mjs writes it: form, email, the cleaned
   answers, photo counts); subs/<email> lists that email's references, newest last. */
import FORMS from '../../site/forms-config.js';
import { getJSON, setJSON, takeLock, dropLock } from './store.mjs';
import { todayIST } from './forms.mjs';
import { configured, listedWhy, FORM_TABLES } from './airtable.mjs';
import { sendCoHostEmail, mailReady } from './notify.mjs';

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

/* may this email open and change this answer? The person who sent it, and each co-host named on a
   proposal (while they're on it: a co-host taken off loses it) */
export function mayEdit(a, email) {
  email = String(email || '').trim().toLowerCase();
  if (!a || !a.email || !email || !FORMS.forms[a.form]) return false;
  return a.email === email || ((a.data && a.data.coHosts) || []).some(function (p) { return p && p.email === email; });
}
/* note the answer under each co-host's email too, so they can log in and find it */
/* and email each co-host once (the first time they're on it), so they know to log in */
export async function addCoHosts(a) {
  var news = [];
  for (var p of ((a.data && a.data.coHosts) || [])) {
    if (p && p.email && p.email !== a.email) {
      try { await addSub(p.email, a.id, a.form); } catch (e) { console.error('Co-host list failed for ' + a.id); }
      news.push(p);
    }
  }
  if (!news.length || !(mailReady() || globalThis.__MBC_MAIL)) return;
  var saved = await getJSON('apply/' + a.id); if (!saved) return;
  var told = saved.coMailed || [], f = FORMS.forms[a.form] || {}, changed = false;
  for (var c of news) {
    if (told.indexOf(c.email) >= 0) continue;
    try { await sendCoHostEmail(c.email, c.name, String((a.data && a.data.name) || 'The lead host'), String((a.data && a.data.title) || ''), a.id, f.closes); told.push(c.email); changed = true; }
    catch (e) { console.error('Co-host email failed for ' + a.id + ': ' + (e && (e.code || e.name))); }
  }
  if (changed) { saved = await getJSON('apply/' + a.id); if (saved) { saved.coMailed = told; await setJSON('apply/' + a.id, saved); } }
}
/* one answer, if this email may open it (mayEdit); else null */
export async function ownSub(email, ref) {
  if (!/^[A-Z]{3}-[0-9A-F]{8}$/.test(String(ref || ''))) return null;
  var a = await getJSON('apply/' + ref);
  return mayEdit(a, email) ? a : null;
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
    if (!f || !mayEdit(a, email)) continue;   /* e.g. a co-host taken off the proposal */
    var open = formOpen(a.form), locked = '';
    /* listed by the team: shown as SEE ANSWERS (if Airtable can't be asked, the form page asks again) */
    if (open) { try { locked = await lockedWhy(a); } catch (e) { locked = ''; } }
    out.push({ ref: a.id, form: a.form, noun: f.noun, cohost: a.email !== String(email).trim().toLowerCase(), name: f.named ? String((a.data || {})[f.named] || '') : '', at: a.at, edited: a.edited || null,
      closes: f.closes || null, open: open && !locked, locked: locked || null });
  }
  return out;
}
