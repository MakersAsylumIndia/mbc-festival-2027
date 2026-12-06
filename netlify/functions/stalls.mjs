/* Runs by itself every 10 minutes (a Netlify scheduled function; it has no web address).
   Emails a pay link to each Maker Market stall the team has set to Approved in Airtable, and
   finishes stall payments nobody confirmed. How: lib/stalls.mjs.
   Netlify stops a scheduled function after 30 seconds; whatever's left is done 10 minutes later. */
import { configured } from '../lib/airtable.mjs';
import { secret } from '../lib/passes.mjs';
import { syncStalls } from '../lib/stalls.mjs';

export const config = { schedule: '*/10 * * * *' };

export default async function () {
  var start = Date.now(), done = { skipped: true };
  if (configured() && secret()) {
    try { done = await syncStalls(function () { return Date.now() - start < 24e3; }); }
    catch (e) { console.error('Stalls: ' + e.message); done = { failed: true }; }
  }
  console.log('stalls: ' + JSON.stringify(done));
  return new Response(JSON.stringify(done), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
