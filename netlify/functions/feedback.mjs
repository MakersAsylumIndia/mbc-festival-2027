/* Feedback on a form just sent or a payment just made (the card under the thank-you).
   POST { t, rating: 1–5, text, named } → 200 saved / 409 already rated / 403 token not right.
   How it works, and how anonymous ratings stay anonymous: lib/feedback.mjs. */
import { json } from '../lib/core.mjs';
import { secret } from '../lib/passes.mjs';
import { configured } from '../lib/airtable.mjs';
import { limited } from '../lib/limit.mjs';
import { giveFeedback } from '../lib/feedback.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var lim = await limited('feedback', req, context); if (lim) return lim;
  if (!secret() || !configured()) return json(503, { ok: false, message: 'Feedback isn’t switched on yet.' });
  var b; try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'That didn’t arrive properly.' }); }
  try { var r = await giveFeedback(b); return json(r.status, r.body); }
  catch (e) { console.error('Feedback failed: ' + e.message); return json(503, { ok: false, message: 'We couldn’t save that just now. Try again in a minute.' }); }
}
