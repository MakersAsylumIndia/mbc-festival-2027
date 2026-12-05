/* The team app's rules: what a scan at a checkpoint means for a pass.
   The rules themselves are in site/checkin-rules.js, shared with the scanner page. */
import { TICKETS } from './core.mjs';
import { getJSON } from './store.mjs';
import { readQr, normId } from './passes.mjs';
import { label } from './notify.mjs';
import makeRules from '../../site/checkin-rules.js';

export var RULES = makeRules(TICKETS);

/* the scanned QR text, or a pass ID typed by hand */
export function passIdFrom(b) { return readQr(b.qr) || normId(b.code); }

/* exp: for studio attendance, the number of the studio the team member is at */
export async function check(id, pointId, day, exp) {
  if (!RULES.point(pointId)) return { error: 'Pick what you\'re scanning for.' };
  if (RULES.allDays().indexOf(day) < 0) return { error: 'Pick a festival day.' };
  var p = id && await getJSON('pass/' + id);
  if (!p) return { error: 'No pass found. Check the code, or scan again.', notFound: true };
  var j = RULES.judge(p, pointId, day, exp);
  if (j.error) return { error: j.error };
  var key = 'use/' + p.id + '/' + j.key;
  var r = { pass: { id: p.id, name: p.name, kind: p.kind, label: label(p), ref: p.ref, meal: !!p.meal, stay: !!p.stay, test: !!p.test, claimed: !!p.claimedAt },
    point: j.point, day: day, exp: j.point.studio ? Number(exp) : undefined, used: (await getJSON(key)) || null, valid: j.valid, covered: j.covered, key: key };
  if (j.reason) r.reason = j.reason;
  if (j.note) r.note = j.note;
  if (j.price) r.price = j.price;
  /* checking out a bed nobody checked in: allowed, but say so */
  if (j.valid && j.point.id === 'bedout' && !r.used && !(await getJSON('use/' + p.id + '/event/bedin'))) r.note = 'No bed check-in was recorded for this pass.';
  return r;
}
