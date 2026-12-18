/* The Studio Experiments for the website's pages (home, tickets, team scanner).
   GET → { list: [live residencies with seats taken], upcoming: [coming soon: { n, name, theme, icon, desc, slot }], all: [{ n, label, live }],
         seats: { am, pm, total, left } (seats per slot; Resident passes left = the smaller slot minus residents sold) }
   Comes from the copy of the Airtable table "Live residencies" (lib/catalog.mjs), refreshed
   when it's more than 3 minutes old. Nothing private: no costs, no contact details. */
import { expName, residentSeats } from '../lib/core.mjs';
import { sold } from '../lib/store.mjs';
import { residencies } from '../lib/catalog.mjs';
import { withCrops } from '../lib/crops.mjs';

export default async function (req) {
  if (req.method !== 'GET') return new Response('Use GET.', { status: 405 });
  var c = await residencies(3 * 60e3);
  if (!c) return new Response(JSON.stringify({ list: null }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  var s = await sold();
  var list = c.list.filter(function (e) { return e.live; }).map(function (e) {
    return Object.assign({ n: e.n, name: e.name, theme: e.theme, cap: e.cap, taken: Math.min(e.cap, (s.exp || [])[e.n - 1] || 0) }, e.show);
  });
  /* coming soon: not bookable, so only what the cards need (no photos, hosts or seats) */
  var upcoming = c.list.filter(function (e) { return e.upcoming; }).map(function (e) {
    return { n: e.n, link: (e.show && e.show.link) || '', name: e.name, theme: e.theme || '', icon: (e.show && e.show.icon) || 'wrench', desc: String((e.show && e.show.desc) || '').slice(0, 600), slot: e.slot || '' };
  });
  var all = c.list.filter(function (e) { return e.status !== 'Draft' && e.status !== 'Removed' && e.status !== 'Upcoming'; }).map(function (e) { return { n: e.n, label: expName(e), live: e.live }; });
  return new Response(JSON.stringify(await withCrops({ at: c.at, list: list, upcoming: upcoming, all: all, seats: residentSeats(s) })), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30', 'Netlify-CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=120' }
  });
}
