/* The team app's rules: what a scan at a checkpoint means for a pass. */
import { TICKETS } from './core.mjs';
import { getJSON } from './store.mjs';
import { readQr, normId, point, daysFor } from './passes.mjs';
import { label } from './notify.mjs';

/* the scanned QR text, or a pass ID typed by hand */
export function passIdFrom(b) { return readQr(b.qr) || normId(b.code); }

export async function check(id, pointId, day) {
  var c = point(pointId);
  if (!c) return { error: 'Pick what you\'re scanning for.' };
  if (TICKETS.days.indexOf(day) < 0) return { error: 'Pick a festival day.' };
  var p = id && await getJSON('pass/' + id);
  if (!p) return { error: 'No pass found. Check the code, or scan again.', notFound: true };
  var used = await getJSON('use/' + p.id + '/' + day + '/' + c.id);
  var valid = daysFor(p).indexOf(day) >= 0;
  var r = { pass: { id: p.id, name: p.name, kind: p.kind, label: label(p), ref: p.ref, meal: !!p.meal, test: !!p.test, claimed: !!p.claimedAt },
    point: c, day: day, used: used || null, valid: valid };
  if (!valid) r.reason = p.kind === 'day' ? 'This day pass isn\'t for this day.' : 'Not valid on this day.';
  else if (c.id === 'entry' && p.kind !== 'day') r.note = 'Residents\' passes cover The Festival.';
  if (c.meal) { r.covered = !!p.meal; r.price = c.walkIn; }
  else r.covered = true;
  return r;
}
