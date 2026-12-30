/* The Studio Experiments for the website's pages (home, tickets, team scanner).
   GET → { list: [live residencies with seats taken], upcoming: [coming soon: { n, name, theme, icon, desc, slot }], all: [{ n, label, live }],
         seats: { am, pm, total, left } (seats per slot; Resident passes left = the smaller slot minus residents sold) }
   Comes from the copy of the Airtable table "Live residencies" (lib/catalog.mjs), refreshed
   when it's more than 15 minutes old. Nothing private: no costs, no contact details. */
import { expName, residentSeats, seatsTaken } from '../lib/core.mjs';
import { sold } from '../lib/store.mjs';
import { residencies } from '../lib/catalog.mjs';
import { withCrops } from '../lib/crops.mjs';

export default async function (req) {
  if (req.method !== 'GET') return new Response('Use GET.', { status: 405 });
  var c = await residencies(15 * 60e3);
  if (!c) return new Response(JSON.stringify({ list: null }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  var s = await sold();
  var list = c.list.filter(function (e) { return e.live; }).map(function (e) {
    /* taken: seats taken (a two-group residency: in its morning group of cap; taken2 in its afternoon group of cap2) */
    var x = { n: e.n, name: e.name, theme: e.theme, cap: e.cap, taken: Math.min(e.cap, seatsTaken(s, e.n, e.slot === 'both' ? 'am' : e.slot)) };
    if (e.slot === 'both') { x.cap2 = e.cap2 || e.cap; x.taken2 = Math.min(x.cap2, seatsTaken(s, e.n, 'pm')); }
    return Object.assign(x, e.show);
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
