/* Runs by itself every 10 minutes (a Netlify scheduled function; it has no web address).
   Gives free passes, with meals, to the hosts, speakers, volunteers and award nominees the
   team has selected in Airtable, and stops them when they're unselected. How: rolepasses.mjs.
   Netlify stops a scheduled function after 30 seconds; whatever's left is done 10 minutes later. */
import { configured } from '../lib/airtable.mjs';
import { secret } from '../lib/passes.mjs';
import { syncRolePasses } from '../lib/rolepasses.mjs';

export const config = { schedule: '*/10 * * * *' };

export default async function () {
  var start = Date.now(), done = { skipped: true };
  if (configured() && secret()) {
    try { done = await syncRolePasses(function () { return Date.now() - start < 24e3; }); }
    catch (e) { console.error('Role passes: ' + e.message); done = { failed: true }; }
  }
  console.log('role-passes: ' + JSON.stringify(done));
  return new Response(JSON.stringify(done), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
