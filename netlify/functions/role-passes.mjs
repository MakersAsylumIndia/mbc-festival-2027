/* Runs by itself every 30 minutes (a Netlify scheduled function; it has no web address).
   Gives free passes to the hosts and co-hosts, speakers, volunteers and award nominees the
   team has selected in Airtable, and to the guests an admin added on the team page (Free
   passes), and stops them when they're unselected. How: rolepasses.mjs.
   Netlify stops a scheduled function after 30 seconds; whatever's left is done 30 minutes later. */
import { configured } from '../lib/airtable.mjs';
import { secret } from '../lib/passes.mjs';
import { syncRolePasses } from '../lib/rolepasses.mjs';
import { countAs } from '../lib/usage.mjs';

countAs('role-passes');   /* its Airtable calls, on usage.html */
export const config = { schedule: '7,37 * * * *' };

export default async function () {
  var start = Date.now(), done = { skipped: true };
  if (configured() && secret()) {
    try { done = await syncRolePasses(function () { return Date.now() - start < 24e3; }); }
    catch (e) { console.error('Role passes: ' + e.message); done = { failed: true }; }
  }
  console.log('role-passes: ' + JSON.stringify(done));
  return new Response(JSON.stringify(done), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
