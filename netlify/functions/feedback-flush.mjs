/* Runs by itself every hour (a Netlify scheduled function; it has no web address). Sends the
   ratings waiting in the queue to the Feedback table in Airtable, in a shuffled order, so an
   anonymous rating can't be matched to a form by the time it appears. How: lib/feedback.mjs. */
import { configured } from '../lib/airtable.mjs';
import { flushFeedback } from '../lib/feedback.mjs';

export const config = { schedule: '23 * * * *' };

export default async function () {
  var start = Date.now(), done = { skipped: true };
  if (configured()) {
    try { done = await flushFeedback(function () { return Date.now() - start < 24e3; }); }
    catch (e) { console.error('Feedback flush: ' + e.message); done = { failed: true }; }
  }
  console.log('feedback-flush: ' + JSON.stringify(done));
  return new Response(JSON.stringify(done), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
