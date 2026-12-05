/* Small helpers shared by submit-form.mjs (the answers) and apply-photo.mjs (the photos). */
import crypto from 'node:crypto';
import { secret } from './passes.mjs';

/* the photo-upload signature handed back with a form's reference: proves the photos belong to
   that answer, until exp (ms). Uses MBC_SECRET. */
export function uploadSig(id, exp) { return crypto.createHmac('sha256', secret()).update('apply|' + id + '|' + exp).digest('hex'); }
/* today's date in India, YYYY-MM-DD (forms close at the end of their last day, India time) */
export function todayIST(now) { return new Date((now || globalThis.__MBC_NOW || Date.now()) + 5.5 * 3600e3).toISOString().slice(0, 10); }
