/* Is this email or phone already on a paid pass? Answers only yes or no. */
import { json } from '../lib/core.mjs';
import { getJSON } from '../lib/store.mjs';

export default async function (req) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var b; try { b = await req.json(); } catch (e) { b = {}; }
  var key = String(b.key || '');
  if (!/^(e:[^\s]{3,200}|p:\d{8,16})$/.test(key)) return json(200, { taken: false });
  return json(200, { taken: !!(await getJSON('contact/' + key)) });
}
