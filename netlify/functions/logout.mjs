/* Log out: end this session (so a copy of the cookie stops working too) and clear the cookie. */
import { clearCookie, endSession } from '../lib/passes.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  var lim = await limited('logout', req, context); if (lim) return lim;
  try { await endSession(req); } catch (e) { console.error('Logout: ' + (e && e.name)); }
  return new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': clearCookie() } });
}
