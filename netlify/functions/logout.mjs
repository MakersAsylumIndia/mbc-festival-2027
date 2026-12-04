/* Log out: clear the session cookie. */
import { clearCookie } from '../lib/passes.mjs';

export default async function () {
  return new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': clearCookie() } });
}
