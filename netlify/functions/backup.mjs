/* Runs by itself once a day (a Netlify scheduled function; it has no web address).
   Copies the orders, passes, people, check-ins and counts into a separate Netlify Blobs
   store, "mbc-backups", one copy per day, and keeps the last 14 days. A mistake or a bad
   change to the website can then be undone from yesterday's copy.
   It's still inside Netlify: it doesn't protect against losing the Netlify site itself.
   Login codes, sessions, locks, rate-limit markers and unpaid orders aren't copied. */
import { listKeys, getJSON, storeName } from '../lib/store.mjs';

export const config = { schedule: '@daily' };

var KEEP = 14, SKIP = /^(otp|otplock|revoked|lock|cancel|rate|pending|watch|alert|refund-seen|reminded|img|airuse)\//;   /* img/: residency photos, copies of Airtable's; airuse/: today's Airtable call counts (finished days are in airday/) */

async function backups() {
  if (globalThis.__MBC_BACKUPS) return globalThis.__MBC_BACKUPS;   /* used by the local tests */
  var m = await import('@netlify/blobs');
  return m.getStore({ name: 'mbc-backups', consistency: 'strong' });
}

export default async function () {
  var keys = (await listKeys('')).filter(function (k) { return !SKIP.test(k); }), data = {};
  for (var i = 0; i < keys.length; i += 20) {   /* 20 at a time, to finish well inside Netlify's 30 seconds */
    var part = keys.slice(i, i + 20), vals = await Promise.all(part.map(function (k) { return getJSON(k).catch(function () { return null; }); }));
    part.forEach(function (k, j) { if (vals[j] !== null) data[k] = vals[j]; });
  }
  var day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10), store = await backups(), name = storeName() + '/' + day;
  await store.setJSON(name, { at: new Date().toISOString(), store: storeName(), keys: Object.keys(data).length, data: data });
  var old = ((await store.list({ prefix: storeName() + '/' })).blobs || []).map(function (b) { return b.key; }).sort();
  for (var j = 0; j < old.length - KEEP; j++) await store.delete(old[j]);
  console.log('backup: ' + name + ', ' + Object.keys(data).length + ' records');
  return new Response(JSON.stringify({ ok: true, name: name, keys: Object.keys(data).length }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
