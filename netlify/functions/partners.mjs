/* The partner logos for the home page.
   GET → { at, list: [{ name, link, category, light, dark }] }  (list is null when there's no copy yet)
   Comes from the copy of the Airtable table "Live Partners" (lib/partners.mjs), refreshed when it's
   more than 15 minutes old. Only rows ticked "Show on website"; no contact details ever. */
import { partners } from '../lib/partners.mjs';

export default async function (req) {
  if (req.method !== 'GET') return new Response('Use GET.', { status: 405 });
  var c = await partners(15 * 60e3);
  return new Response(JSON.stringify({ at: c ? c.at : 0, list: c ? c.list : null }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30', 'Netlify-CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=120' }
  });
}
