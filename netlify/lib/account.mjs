/* What a logged-in person sees, and claiming passes on the first login.

   Who sees what:
   - a Resident or day-pass holder: their own pass, with its QR code.
   - an adult resident: also the QR codes of the children in their order.
   - the buyer: every ticket in the order (no QR codes of other people: each
     resident claims their own), the children's QR codes, and can fix a
     ticket's email or phone. */
import QRCode from 'qrcode';
import { TICKETS, expName, oneStudio, slotsToPick } from './core.mjs';
import { getJSON, setJSON, remove, loadResidencies } from './store.mjs';
import { qrText, getPerson, setPerson, point, daysFor, todayIST, imageLink } from './passes.mjs';
import { label, niceDays, sendPassEmail, sendPassWhatsApp } from './notify.mjs';
import { pushClaim } from './airtable.mjs';
import { studios, pickOpen, pickGrace } from './residency.mjs';
import { listSubs } from './submissions.mjs';
import { listDrafts } from './drafts.mjs';
import { hostView } from './hosting.mjs';
import { freeSlots, canPick } from './hostpick.mjs';

var DAY = { sat: 'Saturday 23 Jan', sun: 'Sunday 24 Jan', both: 'Saturday 23 + Sunday 24 Jan' };

/* passes this email may show at the venue: own + children of orders they're in */
async function showable(email, person) {
  var own = [], kids = [], orders = [];
  for (var i = 0; i < person.passes.length; i++) { var p = await getJSON('pass/' + person.passes[i]); if (p) own.push(p); }
  var orderIds = person.buyerOf.slice();
  own.forEach(function (p) { if (p.kind === 'resident' && p.adult && orderIds.indexOf(p.orderId) < 0) orderIds.push(p.orderId); });
  for (var j = 0; j < orderIds.length; j++) {
    var rec = await getJSON('paid/' + orderIds[j]); if (!rec) continue;
    orders.push({ id: orderIds[j], rec: rec, buyer: person.buyerOf.indexOf(orderIds[j]) >= 0 });
    for (var k = 0; k < rec.children.length; k++) {
      var c = rec.children[k].pass && await getJSON('pass/' + rec.children[k].pass);
      if (c && !kids.some(function (x) { return x.id === c.id; })) kids.push(c);
    }
  }
  return { own: own, kids: kids, orders: orders };
}

async function todayUse(p) {
  var day = todayIST(), out = {};
  if (daysFor(p).indexOf(day) < 0) return null;
  for (var i = 0; i < TICKETS.checkpoints.length; i++) {
    var c = TICKETS.checkpoints[i], u = await getJSON('use/' + p.id + '/' + (c.once ? 'event' : day) + '/' + c.id);
    if (u) out[c.id] = u.at;
  }
  return out;
}
async function card(p, withQr) {
  var c = { id: p.id, kind: p.kind, name: p.name, label: label(p), ref: p.ref, meal: !!p.meal, stay: !!p.stay, adult: p.adult !== false, studios: oneStudio(p) ? 1 : 2,
    experiment: (p.expN && expName(TICKETS.experiments[p.expN - 1])) || p.experiment || '',
    experiment2: (p.expN2 && expName(TICKETS.experiments[p.expN2 - 1])) || p.experiment2 || '', day: p.day ? DAY[p.day] : '', test: !!p.test, claimedAt: p.claimedAt };
  if (p.kind === 'role') { c.roles = p.roles || []; c.daysText = niceDays(p.days); c.experiment = ''; c.experiment2 = '';
    /* a host's free residency: what they picked, or the half of the day they can pick in */
    if (p.attend) c.free = { name: expName(TICKETS.experiments[p.attend - 1]), slot: p.attendSlot }; else if (canPick(p)) c.freeSlots = freeSlots(p); }
  if (p.void) { c.cancelled = p.void.at; return c; }   /* cancelled and refunded: no QR code */
  if (withQr) { c.qr = await QRCode.toString(qrText(p.id), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }); c.today = await todayUse(p); }
  return c;
}

export async function view(email, team) {
  await loadResidencies();
  var person = await getPerson(email);
  var out = { email: email, team: !!team, whatsapp: !!(person && person.whatsapp), passes: [], orders: [] };
  out.forms = await listSubs(email);
  out.drafts = await listDrafts(email);   /* forms they started and saved to finish later (drafts.mjs) */   /* forms they sent from the website (see and change them until they close) */
  try { var h = await hostView(email); if (h) out.hosting = h; }   /* Studio Experiment hosts: who signed up (hosting.mjs) */
  catch (e) { console.error('Host view failed: ' + e.message); }
  if (!person) return out;
  var s = await showable(email, person);
  for (var i = 0; i < s.own.length; i++) out.passes.push(await card(s.own[i], true));
  for (var j = 0; j < s.kids.length; j++) out.passes.push(await card(s.kids[j], true));
  var exps = TICKETS.experiments;
  s.orders.filter(function (o) { return o.buyer; }).forEach(function (o) {
    var r = o.rec;
    out.orders.push({ ref: r.ref, id: o.id, cancelled: r.status === 'cancelled' ? r.cancelled.at : null, tickets:
      r.residents.map(function (x, i) { var e = exps[x.experiment - 1], e2 = exps[x.experiment2 - 1];
        return { i: i, kind: 'resident', pass: x.pass, name: x.name, adult: x.adult !== false, dob: x.dob, email: x.email, phone: x.phone, exp: expName(e), exp2: expName(e2), studios: oneStudio(x) ? 1 : 2, meal: x.meal, stay: x.stay, cancelled: x.cancelled || null }; })
      .concat(r.children.map(function (x) { return { kind: 'child', pass: x.pass, name: x.name, dob: x.dob, meal: x.meal, stay: x.stay, cancelled: x.cancelled || null }; }))
      .concat(r.dayPasses.map(function (x, i) { return { i: i, kind: 'day', pass: x.pass, name: x.name, email: x.email, phone: x.phone, day: DAY[x.day] || x.day, cancelled: x.cancelled || null }; })) });
  });
  /* residents booked without a residency: what they can pick, and until when */
  var needs = out.passes.some(function (p) { return p.kind === 'resident' && slotsToPick(p).length && !p.cancelled; }) ||
    out.orders.some(function (o) { return !o.cancelled && o.tickets.some(function (t) { return t.kind === 'resident' && slotsToPick({ studios: t.studios, experiment: t.exp, experiment2: t.exp2 }).length && !t.cancelled; }); });
  if (needs || out.passes.some(function (p) { return p.freeSlots && !p.cancelled; })) out.pick = { soft: TICKETS.residency.softBy, by: TICKETS.residency.pickBy, open: pickOpen(), grace: pickGrace(), studios: await studios() };
  return out;
}

/* first successful login: mark the person's own passes claimed and send the QR
   codes (email always; WhatsApp only if they opted in). Errors are logged, never
   block the login. */
export async function claim(email) {
  var person = await getPerson(email); if (!person) return;
  var s = await showable(email, person), fresh = [];
  for (var i = 0; i < s.own.length; i++) {
    var p = s.own[i];
    if (p.claimedAt || p.void) continue;
    p.claimedAt = new Date().toISOString(); await setJSON('pass/' + p.id, p); fresh.push(p);
    await remove('unclaimed/' + p.id);
    try { await pushClaim(p); } catch (e) { console.error('Airtable claim failed for ' + p.id + ': ' + e.message); }   /* e.message has no personal data (see airtable.mjs) */
  }
  if (person.mailedAt) return;
  var send = s.own.concat(s.kids).filter(function (p) { return !p.void; });
  if (!send.length) return;
  try { await sendPassEmail(email, send); person.mailedAt = new Date().toISOString(); await setPerson(email, person); }
  catch (e) { console.error('Pass email failed: ' + (e && (e.code || e.name))); }
  if (person.whatsapp) await whatsappPasses(person, s.own);
}
export async function whatsappPasses(person, passes) {
  passes = passes.filter(function (p) { return !p.void; });
  for (var i = 0; i < passes.length; i++) {
    try { await sendPassWhatsApp(passes[i].phone || person.phone, passes[i], imageLink(passes[i].id)); }
    catch (e) { console.error('WhatsApp pass failed for ' + passes[i].id + ': ' + (e && e.name)); }
  }
}
export { showable };
export function cp(id) { return point(id); }
