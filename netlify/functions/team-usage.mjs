/* Airtable calls page, admins only (Netlify env MBC_ADMIN, and on the team list): how many
   calls the website made to Airtable each day, by job and by table (lib/usage.mjs).
   GET → { ok, today, jobs: { id: label }, days: [{ day, total, jobs: { id: n }, tables: { name: { read, write } } }] }
   Newest day first, up to 31 days. Only numbers: nothing about any person. */
import { json } from '../lib/core.mjs';
import { readSession } from '../lib/passes.mjs';
import { isAdmin } from '../lib/checkin.mjs';
import { limited } from '../lib/limit.mjs';
import { usageDays, dayIST, JOBS } from '../lib/usage.mjs';

export default async function (req) {
  if (req.method !== 'GET') return json(405, { ok: false, message: 'Use GET.' });
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team || !isAdmin(s.email)) return json(403, { ok: false, message: 'Only an admin can see this.' });
  var lim = await limited('team-usage', req, null, s.email); if (lim) return lim;
  return json(200, { ok: true, today: dayIST(), jobs: JOBS, days: await usageDays(31) });
}
