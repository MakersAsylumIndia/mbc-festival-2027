/* "People of the Festival" for the home page.
   GET → { at, list: [{ name, title, role, link, photo }] }
   Comes from the copy of the Airtable table "People of the Festival" (lib/people.mjs), refreshed
   when it's more than 15 minutes old. Only rows ticked "Show on website"; no email or phone ever. */
import { people } from '../lib/people.mjs';
import { withCrops } from '../lib/crops.mjs';

export default async function (req) {
  if (req.method !== 'GET') return new Response('Use GET.', { status: 405 });
  var c = await people(15 * 60e3);
  return new Response(JSON.stringify(await withCrops({ at: c ? c.at : 0, list: c ? c.list : null })), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30', 'Netlify-CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=120' }
  });
}
