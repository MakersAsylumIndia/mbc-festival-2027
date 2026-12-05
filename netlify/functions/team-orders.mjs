/* Orders page, admins only (Netlify env MBC_ADMIN): every paid order, newest first, with
   who's on it, so the team can search and open one. Money from Razorpay (fee, refunds) is
   fetched only when an order is opened (team-cancel.mjs).
   GET → { orders: [{ ref, buyer, email, phone, total, paidAt, status, test, people: [...] }] }
   status: paid | partly | cancelled | check */
import { json } from '../lib/core.mjs';
import { readSession } from '../lib/passes.mjs';
import { listKeys, getJSON } from '../lib/store.mjs';
import { isAdmin } from '../lib/checkin.mjs';
import { limited } from '../lib/limit.mjs';

function status(r) {
  if (r.status === 'cancelled') return 'cancelled';
  if (r.flags && r.flags.length) return 'check';
  return r.partly ? 'partly' : 'paid';
}

export default async function (req) {
  if (req.method !== 'GET') return json(405, { message: 'Use GET.' });
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team || !isAdmin(s.email)) return json(403, { ok: false, message: 'Only an admin can see all orders.' });
  var lim = await limited('team-orders', req, null, s.email); if (lim) return lim;

  var ks = await listKeys('paid/'), recs = [];
  for (var i = 0; i < ks.length; i += 25) {      /* 25 at a time, so a big list stays quick */
    recs = recs.concat(await Promise.all(ks.slice(i, i + 25).map(function (k) { return getJSON(k).catch(function () { return null; }); })));
  }
  var orders = recs.filter(function (r) { return r && r.ref && r.complete !== false; }).map(function (r) {
    var off = r.status === 'cancelled' ? r.cancelled.at : null;
    function who(kind) { return function (x) { return { kind: kind, name: x.name, email: x.email || '', phone: x.phone || '', day: x.day || '', cancelled: x.cancelled || off || null }; }; }
    return { ref: r.ref, buyer: r.buyer.name, email: r.buyer.email, phone: r.buyer.phone, total: r.total, paidAt: r.paidAt, status: status(r), test: !!r.test,
      people: r.residents.map(who('resident')).concat(r.children.map(who('child')), r.dayPasses.map(who('day'))) };
  }).sort(function (a, b) { return String(b.paidAt).localeCompare(String(a.paidAt)); });
  return json(200, { ok: true, orders: orders });
}
