/* Photos of people on the website, cropped so the face sits in the middle: admins only
   (Netlify env MBC_ADMIN, and on the team list). The "Photos" page, photos.html.
   GET                         → { ok, list: [{ id, src, name, where: [..], crop }] }
                                 every person's photo the website shows now: hosts and co-hosts
                                 of live Studio Experiments, Live speakers, line-up acts and People
                                 of the Festival. src is the original; crop is the team's
                                 ({ v, x, y, s, at, by }) or null.
   POST ?id=&x=&y=&s=  body: the square photo (WebP or JPEG, at most 1 MB, made by
                                 site/face-crop.js) → saves it as that photo's crop
   DELETE ?id=                 → back to the original photo
   lib/crops.mjs keeps the crops; the website uses one within about two minutes. */
import { json } from '../lib/core.mjs';
import { readSession } from '../lib/passes.mjs';
import { isAdmin } from '../lib/checkin.mjs';
import { limited } from '../lib/limit.mjs';
import { residencies } from '../lib/catalog.mjs';
import { speakers } from '../lib/speakers.mjs';
import { people } from '../lib/people.mjs';
import { lineup } from '../lib/showcase.mjs';
import { cropList, saveCrop, dropCrop, cleanCrop, cropType, parsePhotoId, CROP_MAX } from '../lib/crops.mjs';

/* who's in each photo, and where the website shows it */
async function photos() {
  var by = {}, list = [];
  function add(src, name, where) {
    var p = parsePhotoId(String(src || '').replace(/^\/residency-photo\//, ''));
    if (!p || p.v || !/^\/residency-photo\//.test(src || '')) return;
    if (!by[p.id]) { by[p.id] = { id: p.id, src: '/residency-photo/' + p.id, name: name || '', where: [] }; list.push(by[p.id]); }
    if (where && by[p.id].where.indexOf(where) < 0) by[p.id].where.push(where);
  }
  var r = await residencies(10 * 60e3);
  ((r && r.list) || []).filter(function (e) { return e.live; }).forEach(function (e) {
    ((e.show && e.show.leads) || []).forEach(function (l) { add(l.photo, l.name, (l.role || 'Host') + ' · ' + e.name); });
  });
  var s = await speakers(10 * 60e3);
  ((s && s.list) || []).forEach(function (x) { add(x.photo, x.name, 'Speaker' + (x.title ? ' · ' + x.title : '')); });
  var u = await lineup(10 * 60e3);
  ((u && u.list) || []).filter(function (x) { return x.type === 'act'; }).forEach(function (x) { add(x.photo, x.name, 'Line-up act'); });
  var pp = await people(10 * 60e3);
  ((pp && pp.list) || []).forEach(function (x) { add(x.photo, x.name, 'People of the Festival' + (x.role ? ' · ' + x.role : '')); });
  var crops = await cropList(true);
  list.forEach(function (p) { p.crop = crops[p.id] || null; });
  return list;
}

export default async function (req) {
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team || !isAdmin(s.email)) return json(403, { ok: false, message: 'Only an admin can crop the photos.' });
  var lim = await limited('team-photos', req, null, s.email); if (lim) return lim;
  if (req.method === 'GET') return json(200, { ok: true, list: await photos() });
  var q = new URL(req.url).searchParams, id = String(q.get('id') || '');
  var p = parsePhotoId(id);
  if (!p || p.v) return json(400, { ok: false, message: 'Unknown photo.' });
  var list = await photos(), it = list.filter(function (x) { return x.id === id; })[0];
  try {
    if (req.method === 'DELETE') {
      if (!it) return json(404, { ok: false, message: 'That photo isn’t on the website any more.' });
      await dropCrop(id);
    } else if (req.method === 'POST') {
      if (!it) return json(404, { ok: false, message: 'That photo isn’t on the website any more.' });
      var crop = cleanCrop({ x: q.get('x'), y: q.get('y'), s: q.get('s') });
      if (!crop) return json(400, { ok: false, message: 'That crop didn’t come through. Try again.' });
      var len = +(req.headers.get('content-length') || 0);
      if (len > CROP_MAX) return json(413, { ok: false, message: 'That crop is too big. Try again.' });
      var bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length > CROP_MAX) return json(413, { ok: false, message: 'That crop is too big. Try again.' });
      if (bytes.length < 200 || !cropType(bytes)) return json(415, { ok: false, message: 'That crop didn’t come through as a photo. Try again.' });
      await saveCrop(id, bytes, crop, s.email);
    } else return json(405, { ok: false, message: 'Use GET, POST or DELETE.' });
  } catch (e) {
    if (e && e.message === 'busy') return json(409, { ok: false, message: 'Someone else is saving a crop right now. Try again in a moment.' });
    throw e;
  }
  return json(200, { ok: true, list: await photos(), saved: id });
}
