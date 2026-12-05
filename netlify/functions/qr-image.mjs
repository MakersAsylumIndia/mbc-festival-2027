/* A pass's QR code as a PNG, for WhatsApp's image header (Meta downloads it from
   this link). The link carries its own signature, so pass IDs can't be guessed.
   A cancelled pass has no QR picture. */
import QRCode from 'qrcode';
import { secret, readImageToken, qrText } from '../lib/passes.mjs';
import { getJSON } from '../lib/store.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (!secret()) return new Response('Not found', { status: 404 });
  var lim = await limited('qr-image', req, context); if (lim) return lim;
  var id = readImageToken(new URL(req.url).searchParams.get('t'));
  if (!id) return new Response('Not found', { status: 404 });
  var p = await getJSON('pass/' + id);
  if (!p || p.void) return new Response('Not found', { status: 404 });
  var png = await QRCode.toBuffer(qrText(id), { width: 600, margin: 3, errorCorrectionLevel: 'M' });
  return new Response(png, { status: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=3600', 'X-Robots-Tag': 'noindex' } });
}
