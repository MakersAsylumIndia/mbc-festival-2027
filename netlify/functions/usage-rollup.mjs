/* Runs by itself once a day, at 00:45 India time (a Netlify scheduled function; it has no web address).
   Adds up yesterday's Airtable calls into one record and writes the total to this function's log.
   How: lib/usage.mjs. It makes no Airtable calls itself. */
import { rollUp } from '../lib/usage.mjs';

export const config = { schedule: '15 19 * * *' };   /* 19:15 UTC */

export default async function () {
  var start = Date.now(), days = await rollUp(function () { return Date.now() - start < 24e3; });
  days.forEach(function (d) { console.log('Airtable calls on ' + d.day + ': ' + d.total + ' ' + JSON.stringify(d.jobs)); });
  return new Response(JSON.stringify({ ok: true, days: days.length }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
