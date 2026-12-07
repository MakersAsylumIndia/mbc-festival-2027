/* The team app's rules: what a scan at a checkpoint means for a pass.
   The rules themselves are in site/checkin-rules.js, shared with the scanner page. */
import { TICKETS } from './core.mjs';
import { getJSON, setJSON, loadResidencies } from './store.mjs';
import { readQr, normId } from './passes.mjs';
import { label } from './notify.mjs';
import makeRules from '../../site/checkin-rules.js';

export var RULES = makeRules(TICKETS);

/* ---------- test mode ----------
   Until the event starts (17 Jan, India time) the scanner is in test mode: the team
   picks any day and checkpoint, and marks are practice (kept apart from real ones,
   so nothing gets used up; in Airtable they're ticked Test). From the 17th, or once
   an admin (Netlify env MBC_ADMIN) switches test mode off, it's live: the day is
   today and the checkpoint follows the clock. Bed check-in and check-out can be
   scanned any time on the event days (people arrive and leave at odd hours). */
var START = RULES.allDays()[0], GRACE_MIN = 15;
function clock(ms) { var d = new Date(ms + 5.5 * 3600e3).toISOString(); return { day: d.slice(0, 10), hm: d.slice(11, 16) }; }
export function nowMs() { return globalThis.__MBC_NOW || Date.now(); }   /* tests can set the time */
export function isAdmin(email) {
  email = String(email || '').toLowerCase();
  return !!email && String(process.env.MBC_ADMIN || '').toLowerCase().split(/[\s,;]+/).indexOf(email) >= 0;
}
export async function scanMode(email) {
  var ms = nowMs(), n = clock(ms), set = (await getJSON('settings/scan-test')) || {}, started = n.day >= START;
  return { test: !started && !set.off, started: started, opens: START, today: n.day, hm: n.hm, now: ms,
    admin: !started && isAdmin(email), canCancel: isAdmin(email), offBy: set.off ? set.by : null };
}
export async function setTestMode(on, email) { await setJSON('settings/scan-test', on ? { off: false, by: email, at: new Date().toISOString() } : { off: true, by: email, at: new Date().toISOString() }); }
/* live mode: is this day + checkpoint open right now? Returns an error message, or null */
function liveError(pointId, day, ms) {
  var n = clock(ms);
  if (n.day < START) return 'Test mode is off, so scanning opens on ' + dayName(START) + '.';
  if (day !== n.day) return 'Scanning is for today (' + dayName(n.day) + ') only. Reload the scanner.';
  var c = RULES.point(pointId);
  if (c && c.bed) return null;
  var a = RULES.autoPoint(n.day, n.hm), b = RULES.autoPoint(n.day, clock(ms - GRACE_MIN * 60e3).hm);
  if ((a && a.id === pointId) || (b && b.id === pointId)) return null;
  return a ? 'It’s ' + a.label.toLowerCase() + ' time now, not ' + (c ? c.label.toLowerCase() : 'this') + '. Reload the scanner.' : 'Nothing is on at this time. Bed check-in and check-out work any time.';
}
function dayName(d) { var p = d.split('-').map(Number), x = new Date(Date.UTC(p[0], p[1] - 1, p[2])); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][x.getUTCDay()] + ' ' + p[2] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p[1] - 1]; }

/* the scanned QR text, or a pass ID typed by hand */
export function passIdFrom(b) { return readQr(b.qr) || normId(b.code); }

/* exp: for studio attendance, the number of the studio the team member is at */
export async function check(id, pointId, day, exp) {
  if (!RULES.point(pointId)) return { error: 'Pick what you\'re scanning for.' };
  if (RULES.allDays().indexOf(day) < 0) return { error: 'Pick a festival day.' };
  var mode = await scanMode(), live = !mode.test;
  if (live) { var le = liveError(pointId, day, mode.now); if (le) return { error: le }; }
  var pre = live ? 'use/' : 'try/';   /* practice marks never count for real */
  var p = id && await getJSON('pass/' + id);
  if (!p) return { error: 'No pass found. Check the code, or scan again.', notFound: true };
  await loadResidencies(Math.max(+exp || 0, p.expN || 0, p.expN2 || 0));
  var j = RULES.judge(p, pointId, day, exp);
  if (j.error) return { error: j.error };
  var key = pre + p.id + '/' + j.key;
  var r = { pass: { id: p.id, name: p.name, kind: p.kind, label: label(p), ref: p.ref, meal: !!p.meal, stay: !!p.stay, test: !!p.test, claimed: !!p.claimedAt },
    point: j.point, day: day, practice: !live, exp: j.point.studio ? Number(exp) : undefined, used: (await getJSON(key)) || null, valid: j.valid, covered: j.covered, key: key };
  if (j.reason) r.reason = j.reason;
  /* the order was cancelled and refunded: this pass doesn't work any more */
  if (p.void) { r.valid = false; r.cancelled = true; r.reason = 'This pass was cancelled on ' + dayName(String(p.void.at).slice(0, 10)) + (p.kind === 'role' ? '' : ' (refunded)') + '. It doesn\u2019t work any more.'; delete r.note; return r; }
  if (j.note) r.note = j.note;
  if (j.price) r.price = j.price;
  /* checking out a bed nobody checked in: allowed, but say so */
  if (j.valid && j.point.id === 'bedout' && !r.used && !(await getJSON(pre + p.id + '/event/bedin'))) r.note = 'No bed check-in was recorded for this pass.';
  return r;
}
