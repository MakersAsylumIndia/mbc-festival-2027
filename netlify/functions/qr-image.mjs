/* A pass's QR code as a PNG, for WhatsApp's image header (Meta downloads it from
   this link). The link carries its own signature, so pass IDs can't be guessed. */
import QRCode from 'qrcode';
import { readImageToken, qrText } from '../lib/passes.mjs';

export default async function (req) {
  var id = readImageToken(new URL(req.url).searchParams.get('t'));
  if (!id) return new Response('Not found', { status: 404 });
  var png = await QRCode.toBuffer(qrText(id), { width: 600, margin: 3, errorCorrectionLevel: 'M' });
  return new Response(png, { status: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400', 'X-Robots-Tag': 'noindex' } });
}
