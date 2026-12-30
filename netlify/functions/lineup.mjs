/* The Festival line-up for festival.html: stalls and headline artists.
   GET → { at, list: [{ n, type: 'stall'|'act', name, category, genre, day, time, tagline, about, links, photo }] }
   Only Live rows of the Airtable table "Festival line-up" (lib/showcase.mjs); never the
   contact email or phone. */
import { lineup } from '../lib/showcase.mjs';
import { withCrops } from '../lib/crops.mjs';

export default async function (req) {
  if (req.method !== 'GET') return new Response('Use GET.', { status: 405 });
  var c = await lineup(15 * 60e3);
  return new Response(JSON.stringify(await withCrops({ at: c ? c.at : 0, list: c ? c.list : null })), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30', 'Netlify-CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=120' }
  });
}
