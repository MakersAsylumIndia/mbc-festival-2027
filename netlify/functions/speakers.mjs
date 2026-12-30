/* The speakers for the website (speakers.html, home).
   GET → { at, list: [{ n, name, role, org, title, talk, bio, links, photo, day, time }] }
   Comes from the copy of the Airtable table "Live speakers" (lib/speakers.mjs), refreshed when
   it's more than 15 minutes old. Only Live speakers; no email or phone ever. */
import { speakers } from '../lib/speakers.mjs';
import { withCrops } from '../lib/crops.mjs';

export default async function (req) {
  if (req.method !== 'GET') return new Response('Use GET.', { status: 405 });
  var c = await speakers(15 * 60e3);
  var list = c ? c.list.map(function (s) { var o = Object.assign({}, s); delete o.order; return o; }) : null;
  return new Response(JSON.stringify(await withCrops({ at: c ? c.at : 0, list: list })), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30', 'Netlify-CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=120' }
  });
}
