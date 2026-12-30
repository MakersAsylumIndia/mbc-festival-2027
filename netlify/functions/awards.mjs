/* The Maker Awards nominees for awards.html.
   GET → { at, list: [{ id, name, category, makers, desc, problem, impact, stage, open, source, link, photos }] }
   Only nominations the team ticked "Show on website" in Airtable (lib/showcase.mjs); never the
   nominator's name or contact details. */
import { nominees } from '../lib/showcase.mjs';

export default async function (req) {
  if (req.method !== 'GET') return new Response('Use GET.', { status: 405 });
  var c = await nominees(15 * 60e3);
  return new Response(JSON.stringify({ at: c ? c.at : 0, list: c ? c.list : null }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30', 'Netlify-CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=120' }
  });
}
