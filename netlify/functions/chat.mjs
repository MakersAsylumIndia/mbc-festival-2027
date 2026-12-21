/* Ask MBC: the chat helper on every public page (site/chat.js).
   POST { messages: [{ role: 'user'|'assistant', content }], page } → a stream of lines, one JSON
   object each: { t: "text" } as the answer is written, then { done: true } or { error: "…" }.
   What Claude is told and the limits are in lib/chat.mjs. Needs ANTHROPIC_API_KEY in Netlify's
   environment variables; without it the chat says it's unavailable. Nothing the visitor types
   is stored or logged here. */
import Anthropic from '@anthropic-ai/sdk';
import { json } from '../lib/core.mjs';
import { limited } from '../lib/limit.mjs';
import { cleanChat, pageOf, knowledge, liveText, request, CONTACT } from '../lib/chat.mjs';
import residenciesFn from './residencies.mjs';

var OFF = 'The helper isn\'t available right now. Write to ' + CONTACT + ' and the team will answer.';
var FAIL = 'The helper isn\'t answering right now. Try again in a minute, or write to ' + CONTACT + '.';

/* the page texts, kept for 15 minutes (pages change only when the site is pushed) */
var fixed = null, fixedAt = 0;
async function fixedText(origin) {
  if (fixed && Date.now() - fixedAt < 15 * 60e3) return fixed;
  var got = 0;
  var t = await knowledge(async function (f) {
    var r = await fetch(origin + '/' + f, { headers: { 'User-Agent': 'mbc-chat' } });
    if (!r.ok) return null;
    got++;
    return r.text();
  });
  if (got >= 3) { fixed = t; fixedAt = Date.now(); }
  return t;
}

/* the live Studio Experiments, from the same function the website uses */
async function live(origin) {
  try {
    var r = await residenciesFn(new Request(origin + '/.netlify/functions/residencies'));
    return r.ok ? await r.json() : null;
  } catch (e) { return null; }
}

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { ok: false, message: 'Use POST.' });
  var key = process.env.ANTHROPIC_API_KEY;
  if (!key) return json(503, { ok: false, message: OFF });
  var lim = await limited('chat', req, context); if (lim) return lim;
  if (await limited('chat-all', req, context, 'all')) return json(429, { ok: false, message: 'The helper is very busy right now. Try again later, or write to ' + CONTACT + '.' });

  var raw = await req.text();
  if (raw.length > 64000) return json(413, { ok: false, message: 'This chat is too long. Start a new one.' });
  var body; try { body = JSON.parse(raw); } catch (e) { body = null; }
  var c = cleanChat(body);
  if (c.error) return json(400, { ok: false, message: c.error });

  var origin = new URL(req.url).origin;
  var both = await Promise.all([fixedText(origin), live(origin)]);
  var params = request(both[0], liveText(both[1], pageOf(body.page)), c.messages);
  var client = new Anthropic({ apiKey: key, timeout: 25000, maxRetries: 1 });
  var enc = new TextEncoder();

  var stream = new ReadableStream({
    async start(ctl) {
      function send(o) { ctl.enqueue(enc.encode(JSON.stringify(o) + '\n')); }
      var wrote = false;
      try {
        var s = client.beta.messages.stream(params);
        s.on('text', function (d) { if (d) { wrote = true; send({ t: d }); } });
        var msg = await s.finalMessage();
        if (msg.stop_reason === 'refusal' && !wrote) send({ t: 'I can\'t help with that one. Ask me anything about Make Break Create, or write to ' + CONTACT + '.' });
        else if (!wrote) send({ t: 'Sorry, I don\'t have an answer for that. Write to ' + CONTACT + ' and the team will help.' });
        var u = msg.usage || {};
        console.log('chat ' + msg.model + ' in=' + (u.input_tokens || 0) + ' cached=' + (u.cache_read_input_tokens || 0) + ' cache-write=' + (u.cache_creation_input_tokens || 0) + ' out=' + (u.output_tokens || 0) + ' stop=' + msg.stop_reason);
        send({ done: true });
      } catch (e) {
        console.error('Chat failed: ' + ((e && (e.status || e.name)) || 'error'));
        send({ error: FAIL });
      }
      ctl.close();
    }
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}
