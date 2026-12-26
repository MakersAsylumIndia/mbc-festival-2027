/* Shared logic for the payment functions: prices, checks, signatures.
   Prices come from site/tickets-config.js, the same file the tickets page shows. */
import crypto from 'node:crypto';
import TICKETS from '../../site/tickets-config.js';

export { TICKETS };

/* ---------- Studio Experiments (residencies) ----------
   TICKETS.experiments[n - 1] is residency number n (its No. in the Airtable table "Live residencies").
   The list is replaced at run time from Airtable (store.mjs loadResidencies); site/tickets-config.js
   only has the starting list. live: false = not shown or bookable (Draft or Hidden), but people
   already in it keep their seat. */
export function expName(e) { return e ? (e.theme ? e.name + ' · ' + e.theme : e.name) : ''; }
/* Every resident takes at most one morning seat and one afternoon seat, so the number of Resident passes
   that can be sold is the seats in the smaller slot (live residencies only). A "Decide later"
   resident holds no studio seat yet, so this is what stops overselling. */
export function residentSeats(sold) {
  var cap = { am: 0, pm: 0 };
  /* a residency that runs in both slots has a morning group and an afternoon group, each with its own seats */
  TICKETS.experiments.forEach(function (e, i) { if (expLive(i + 1)) SLOTS.forEach(function (s) { if (inSlot(i + 1, s)) cap[s] += capIn(i + 1, s); }); });
  /* residentPasses (tickets-config.js): a set number of Resident passes, for while residencies are
     still being added; buyers choose "Decide later" and pick once more are live. 0 = the smaller slot. */
  var fixed = +TICKETS.residentPasses || 0, total = fixed > 0 ? fixed : Math.min(cap.am, cap.pm);
  return { am: cap.am, pm: cap.pm, total: total, fixed: fixed > 0, left: Math.max(0, total - ((sold && sold.residents) || 0)) };
}
export function expLive(n) { var e = TICKETS.experiments[n - 1]; return !!e && e.live !== false && !!expSlot(n); }
/* Two Studio Experiments per resident (or one: oneStudio() below). Each residency runs in one slot, every day Mon 18 to
   Fri 22 Jan (the "Slot" in Live residencies): 'am' 9 AM to 1 PM, or 'pm' 2:30 to 6:30 PM (4 hours a day, 20 in all).
   A resident has one of each: the morning one in experiment (and expN on the pass), the
   afternoon one in experiment2 (expN2). A residency with no slot can't be booked.
   Slot "Both" ('both'): the same residency runs twice, a morning group and an afternoon group,
   each with the residency's seats. A resident can't be in both of them. */
export var SLOT = {
  am: { label: 'Morning', time: '9 AM to 1 PM', r: 'experiment', n: 'expN' },
  pm: { label: 'Afternoon', time: '2:30 to 6:30 PM', r: 'experiment2', n: 'expN2' }
};
export var SLOTS = ['am', 'pm'];
/* A Resident pass for just one Studio Experiment (studios: 1): it fills one slot, morning or
   afternoon, and the other half of each day is free. Everyone else has two (passes booked before
   this existed have no studios at all). x: a resident on an order, or a pass. */
export function oneStudio(x) { return !!x && +x.studios === 1; }
/* the slots a resident can still pick in: a one-studio pass is done once either is filled */
export function slotsToPick(x) {
  var open = SLOTS.filter(function (s) { return !x[SLOT[s].r]; });
  return oneStudio(x) && open.length < SLOTS.length ? [] : open;
}
/* a Resident pass's price now, GST included */
export function residentPrice(one, early) { var p = one ? TICKETS.resident.one : TICKETS.resident; return early ? p.early : p.full; }
/* open to residents aged 13–17 ("Open to 13–17" ticked in Airtable); the rest are 18+ only */
export function expTeens(n) { var e = TICKETS.experiments[n - 1]; return !!(e && e.teens); }
export function expSlot(n) { var e = TICKETS.experiments[n - 1]; return (e && (SLOT[e.slot] || e.slot === 'both') && e.slot) || ''; }
/* can residency n be booked for this slot ('am' or 'pm')? */
export function inSlot(n, slot) { var s = expSlot(n); return !!s && (s === slot || s === 'both'); }
/* seats in residency n's group for this slot: a two-group residency's afternoon group has cap2 (Afternoon seats) */
export function capIn(n, slot) { var e = TICKETS.experiments[n - 1]; if (!e) return 0; return expSlot(n) === 'both' && slot === 'pm' ? (+e.cap2 || +e.cap || 0) : (+e.cap || 0); }
/* seats taken in residency n's slot. sold.exp counts every seat in n; sold.exp2 the afternoon ones,
   so a "Both" residency's morning group is exp - exp2. */
export function seatsTaken(s, n, slot) {
  var all = ((s && s.exp) || [])[n - 1] || 0, pm = ((s && s.exp2) || [])[n - 1] || 0;
  if (expSlot(n) !== 'both') return all;
  return slot === 'pm' ? pm : Math.max(0, all - pm);
}
/* how many residency numbers to count: never fewer than an order already uses */
export function expSlots(arr) { return Math.max(TICKETS.experiments.length, (arr || []).length); }
function slots(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }

/* ---------- small helpers ---------- */
/* Did this Razorpay payment pay for an order of `total` rupees? Either exactly the total, or (with
   Razorpay's Convenience Fee model, where the buyer pays the payment fee on top) the total plus
   Razorpay's own fee for it (pay.fee, GST included). INR only. */
export function paysFor(pay, total) {
  if (!pay || pay.currency && pay.currency !== 'INR') return false;
  var want = Math.round(total * 100), amt = +pay.amount, fee = +pay.fee || 0;
  return amt === want || (fee > 0 && amt - fee === want);
}
/* the convenience fee the buyer paid on top of the total (0 if none), in rupees */
export function feeOnTop(pay, total) { var x = (+pay.amount || 0) - Math.round(total * 100); return x > 0 ? x / 100 : 0; }
export function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
export function hmac(secret, text) { return crypto.createHmac('sha256', secret).update(text).digest('hex'); }
export function sameSig(a, b) {
  a = Buffer.from(String(a || '')); b = Buffer.from(String(b || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/* short order reference people can read out on the phone, e.g. MBC-7K2QF */
export function newRef() {
  var abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', b = crypto.randomBytes(5), s = '';
  for (var i = 0; i < 5; i++) s += abc[b[i] % abc.length];
  return 'MBC-' + s;
}
/* early bird pricing is on until TICKETS.earlyBirdEnds (coupons only work after it) */
/* a paid order that used a coupon (store.mjs finalize; counted by lib/coupons.mjs) */
export function couponUseKey(code, orderId) { return 'coupon-use/' + String(code || '').trim().toUpperCase() + '/' + (orderId || ''); }
export function earlyBird(now) { return (now || globalThis.__MBC_NOW || Date.now()) < new Date(TICKETS.earlyBirdEnds).getTime(); }

/* ---------- ages, worked out on the first day ---------- */
var AGES = Object.assign({ maxAge: 100 }, TICKETS.resident.ages);
export function ageOf(dob) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '')) return null;
  var b = dob.split('-').map(Number), on = AGES.ageOn.split('-').map(Number);
  var t = new Date(b[0], b[1] - 1, b[2]); if (t.getMonth() !== b[1] - 1) return null;
  var a = on[0] - b[0]; if (on[1] < b[1] || (on[1] === b[1] && on[2] < b[2])) a--;
  return a < 0 || a > AGES.maxAge ? null : a;   /* not born yet, or older than anyone coming */
}

/* ---------- contact keys: the same shape the tickets page uses ---------- */
export function emailKey(e) { e = String(e || '').trim().toLowerCase(); return e ? 'e:' + e : ''; }
/* a phone number typed at login, matched to the one on a pass: Indian numbers may be typed
   without +91 or with a leading 0 */
export function telKey(p) {
  var d = String(p || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '0') d = d.slice(1);
  if (d.length === 10) d = '91' + d;
  return d.length >= 11 && d.length <= 15 ? 't:' + d : '';
}
export function phoneKey(p) { var d = String(p || '').replace(/\D/g, ''); return d.length >= 8 && d.length <= 15 ? 'p:' + d : ''; }   /* 15: the longest number with its country code */

var EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
var clean = function (s, n) { return String(s == null ? '' : s).trim().slice(0, n || 120); };
var yes = function (v) { return v === true; };

/* =====================================================================
   price(): works out the real amount from the people in the order.
   It ignores any totals the browser sent. `sold` is what's already paid
   for (beds, Studio Experiment seats), so we never oversell.
   coupon: what lib/coupons.mjs findCoupon() found for the order's code (or null). It takes
   its percentage off the Resident Passes only, and only once early bird has ended.
   Returns { errors: [...] } or the priced order.
   ===================================================================== */
export function price(input, sold, now, coupon) {
  sold = sold || {};
  now = now || globalThis.__MBC_NOW || Date.now();   /* tests can set the time */
  var errors = [];
  var o = input || {};
  var residents = Array.isArray(o.residents) ? o.residents : [];
  var children = Array.isArray(o.children) ? o.children : [];
  var dayPasses = Array.isArray(o.dayPasses) ? o.dayPasses : [];
  var b = o.buyer || {};
  var R = TICKETS.resident;
  var early = earlyBird(now);

  /* buyer */
  var buyer = { name: clean(b.name), email: clean(b.email).toLowerCase(), phone: clean(b.phone, 24), pincode: clean(b.pincode, 6), city: clean(b.city), district: clean(b.district), state: clean(b.state), country: clean(b.country) || 'India', org: clean(b.org) };
  if (buyer.name.length < 2) errors.push('Add the buyer\'s name.');
  if (!EMAIL.test(buyer.email)) errors.push('Add a valid email for the buyer.');
  if (!phoneKey(buyer.phone)) errors.push('Add a phone number for the buyer.');
  if (buyer.country === 'India' && !buyer.state) errors.push('Add the buyer\'s state (it goes on the GST invoice).');

  /* residents */
  if (residents.length > R.max) errors.push('Up to ' + R.max + ' Resident passes per order.');
  var exps = TICKETS.experiments;
  var res = residents.slice(0, R.max).map(function (p, i) {
    var r = { name: clean(p.name), dob: clean(p.dob, 10), email: clean(p.email).toLowerCase(), phone: clean(p.phone, 24),
      pincode: clean(p.pincode, 6), city: clean(p.city), district: clean(p.district), state: clean(p.state), country: clean(p.country) || 'India',
      experiment: parseInt(p.experiment, 10), experiment2: parseInt(p.experiment2, 10), studios: +p.studios === 1 ? 1 : 2, meal: yes(p.meal), stay: yes(p.stay) };
    var a = ageOf(r.dob), who = 'Resident ' + (i + 1), teen = a !== null && a >= AGES.minResident && a < AGES.adultAge;
    if (r.name.length < 2) errors.push(who + ' needs a name.');
    if (a === null) errors.push(who + ' needs a real date of birth.');
    else if (a < AGES.minResident) errors.push(who + ' is under 13. Add them as a child instead; children come free.');
    if (!EMAIL.test(r.email)) errors.push(who + ' needs a valid email.');
    if (!phoneKey(r.phone)) errors.push(who + ' needs a phone number.');
    /* one Studio Experiment: only the slot they picked is checked; the other half of the day stays free */
    var mine = SLOTS;
    if (oneStudio(r)) {
      mine = SLOTS.filter(function (slot) { return r[SLOT[slot].r] >= 1; });
      if (mine.length > 1) { errors.push(who + ' has a pass for one Studio Experiment. Choose a morning one or an afternoon one, or switch to two Studio Experiments.'); mine = []; }
      else if (!mine.length && !(early && SLOTS.some(function (slot) { var v = p[SLOT[slot].r]; return v === 'later' || v === 0; }))) errors.push(who + ' needs a Studio Experiment.');
      SLOTS.forEach(function (slot) { if (mine.indexOf(slot) < 0) r[SLOT[slot].r] = 0; });
    }
    mine.forEach(function (slot) {
      var k = SLOT[slot].r, n = r[k], word = SLOT[slot].label.toLowerCase();
      if (expLive(n) && inSlot(n, slot)) {
        if (teen && !expTeens(n)) errors.push(who + ' is under 18, and their ' + word + ' Studio Experiment is for ages 18 and up. Choose one open to ages 13–17' + (early ? ', or decide later' : '') + '.');
        return;
      }
      /* early bird: the residencies can be picked later, on My pass */
      if (early && (p[k] === 'later' || p[k] === 0)) { r[k] = 0; return; }
      errors.push(who + (n >= 1 ? '\'s ' + word + ' Studio Experiment isn\'t open any more. Choose another.' : ' needs ' + (slot === 'am' ? 'a ' : 'an ') + word + ' Studio Experiment.'));
    });
    if (r.experiment >= 1 && r.experiment === r.experiment2) errors.push(who + ' has the same Studio Experiment in the mornings and the afternoons. Choose a different one for one of them.');
    r.adult = a !== null && a >= AGES.adultAge; r.teen = teen;
    return r;
  });

  /* residents aged 13–17 come only with an adult resident (18+) in the same order */
  if (res.some(function (r) { return r.teen; }) && !res.some(function (r) { return r.adult; })) errors.push('Residents aged 13–17 need an adult resident (18 or older) in the same order.');

  /* children: free, only with an adult resident in the same order */
  if (children.length > TICKETS.children.max) errors.push('Up to ' + TICKETS.children.max + ' children per order.');
  var kids = children.slice(0, TICKETS.children.max).map(function (k, i) {
    var c = { name: clean(k.name), dob: clean(k.dob, 10), meal: yes(k.meal), stay: yes(k.stay) }, a = ageOf(c.dob);
    if (c.name.length < 2) errors.push('Child ' + (i + 1) + ' needs a name.');
    if (a === null) errors.push('Child ' + (i + 1) + ' needs a real date of birth.');
    else if (a >= AGES.minResident) errors.push('Child ' + (i + 1) + ' is 13 or older, so they need a Resident pass.');
    return c;
  });
  if (kids.length && !res.some(function (r) { return r.adult; })) errors.push('Children need an adult resident (18 or older) in the same order.');

  /* day passes: one named holder each */
  var days = {}; TICKETS.festival.forEach(function (f) { days[f.id] = f; });
  var dps = dayPasses.map(function (g, i) {
    var d = { day: String(g.day), name: clean(g.name), email: clean(g.email).toLowerCase(), phone: clean(g.phone, 24) };
    var who = 'Day pass ' + (i + 1);
    if (!days[d.day]) errors.push(who + ' has an unknown day.');
    if (d.name.length < 2) errors.push(who + ' needs a name.');
    if (!EMAIL.test(d.email)) errors.push(who + ' needs a valid email.');
    if (!phoneKey(d.phone)) errors.push(who + ' needs a phone number.');
    return d;
  });
  TICKETS.festival.forEach(function (f) {
    if (dps.filter(function (d) { return d.day === f.id; }).length > f.max) errors.push('Up to ' + f.max + ' ' + f.label + ' passes per order.');
  });

  if (!res.length && !dps.length) errors.push('Add at least one pass.');

  /* every pass holder needs their own email and phone; residents don't need day passes */
  var seen = {};
  res.concat(dps).forEach(function (p) {
    [emailKey(p.email), phoneKey(p.phone)].forEach(function (k) {
      if (!k) return;
      if (seen[k]) errors.push((k[0] === 'e' ? 'The email ' : 'The phone number ') + k.slice(2) + ' is used for more than one pass. Each pass holder needs their own. Residents don\'t need a day pass.');
      seen[k] = true;
    });
  });

  /* seats and beds left */
  /* expWant: seats per residency (both slots); expWant2: the afternoon ones */
  var expWant = exps.map(function () { return 0; }), expWant2 = exps.map(function () { return 0; });
  res.forEach(function (r) { SLOTS.forEach(function (slot) { var n = r[SLOT[slot].r]; if (n >= 1 && n <= expWant.length) { expWant[n - 1]++; if (slot === 'pm') expWant2[n - 1]++; } }); });
  expWant.forEach(function (all, i) {
    var n = i + 1, both = expSlot(n) === 'both';
    SLOTS.forEach(function (slot) {
      var want = !both ? (slot === 'am' ? all : 0) : slot === 'pm' ? expWant2[i] : all - expWant2[i];
      if (!want) return;
      var left = capIn(n, slot) - seatsTaken(sold, n, slot);
      if (want > left) errors.push(expName(exps[i]) + (both ? ' (' + SLOT[slot].label.toLowerCase() + 's)' : '') + (left > 0 ? ' has only ' + left + ' seat' + (left === 1 ? '' : 's') + ' left.' : ' is full. Choose another Studio Experiment.'));
    });
  });
  if (res.length) {
    var seats = residentSeats(sold);
    if (res.length > seats.left) errors.push(seats.left > 0 ? 'Only ' + seats.left + ' Resident pass' + (seats.left === 1 ? '' : 'es') + ' left.' : 'Resident passes are sold out.');
  }
  var wantDays = { sat: 0, sun: 0, both: 0 };
  dps.forEach(function (d) { if (d.day in wantDays) wantDays[d.day]++; });
  ['sat', 'sun'].forEach(function (id) {
    var f = days[id], cap = f && f.cap;
    if (cap == null) return;
    var want = wantDays[id] + wantDays.both, left = cap - dayUsed(sold, id);
    if (want && want > left) errors.push(left > 0 ? 'Only ' + left + ' Festival pass' + (left === 1 ? '' : 'es') + ' left for ' + f.label + '.' : 'Festival passes for ' + f.label + ' are sold out.');
  });
  var everyone = res.concat(kids);
  /* off sale (tickets-config.js): someone with the page still open from before */
  if (!TICKETS.addonsOnSale && everyone.some(function (x) { return x.meal || x.stay; }))
    errors.push('Meal passes and founder beds aren\'t on sale any more. Reload this page and try again.');
  /* founder beds aren't for orders with anyone under 18: they arrange their own stay */
  if ((kids.length || res.some(function (r) { return r.teen; })) && everyone.some(function (x) { return x.stay; }))
    errors.push('Founder beds aren\'t available for orders with anyone under 18. Untick the founder beds and arrange your own stay.');
  var beds = everyone.filter(function (x) { return x.stay; }).length, meals = everyone.filter(function (x) { return x.meal; }).length;
  var bedCap = TICKETS.addons[1].bedsLeft, bedsLeft = bedCap - (sold.beds || 0);
  if (beds > bedsLeft) errors.push(bedsLeft > 0 ? 'Only ' + bedsLeft + ' founder bed' + (bedsLeft === 1 ? '' : 's') + ' left.' : 'The founder beds are all taken.');

  if (errors.length) return { errors: errors.filter(function (e, i, a) { return a.indexOf(e) === i; }) };

  /* the money, in rupees */
  var ones = res.filter(oneStudio), twos = res.filter(function (r) { return !oneStudio(r); });
  var M = TICKETS.addons[0], S = TICKETS.addons[1];
  var lines = [];
  [[R.label, twos, false], [R.one.label, ones, true]].forEach(function (g) {
    if (g[1].length) lines.push({ label: g[0] + (early ? ' (early bird)' : ''), qty: g[1].length, each: residentPrice(g[2], early), names: g[1].map(function (r) { return r.name; }) });
  });
  if (kids.length) lines.push({ label: 'Children under 13 · free', qty: kids.length, each: 0, names: kids.map(function (k) { return k.name; }) });
  if (meals) lines.push({ label: M.label, qty: meals, each: M.price, names: everyone.filter(function (x) { return x.meal; }).map(function (x) { return x.name; }) });
  if (beds) lines.push({ label: S.label, qty: beds, each: S.price, names: everyone.filter(function (x) { return x.stay; }).map(function (x) { return x.name; }) });
  TICKETS.festival.forEach(function (f) {
    var g = dps.filter(function (d) { return d.day === f.id; });
    if (g.length) lines.push({ label: 'Festival · ' + f.label, qty: g.length, each: f.price, names: g.map(function (d) { return d.name; }) });
  });
  var subtotal = lines.reduce(function (s, l) { return s + l.qty * l.each; }, 0);
  /* a coupon takes money off the Resident Passes only (not day passes, beds or meals), after early bird */
  var cp = coupon && coupon.pct > 0 && coupon.pct <= 100 && !coupon.used && !early && res.length
    ? { code: coupon.code, pct: +coupon.pct, label: coupon.label, limit: coupon.limit || 0, on: 'residents' } : null;
  var discount = cp ? Math.round((twos.length * residentPrice(false, early) + ones.length * residentPrice(true, early)) * cp.pct / 100) : 0;
  coupon = cp;
  var total = subtotal - discount;

  return {
    buyer: buyer, residents: res, children: kids, dayPasses: dps, updates: yes(o.updates),
    lines: lines, subtotal: subtotal, coupon: coupon, discount: discount, total: total,
    use: { beds: beds, meals: meals, exp: expWant, exp2: expWant2, sat: dps.filter(function (d) { return d.day === 'sat'; }).length,
      sun: dps.filter(function (d) { return d.day === 'sun'; }).length, both: dps.filter(function (d) { return d.day === 'both'; }).length, residents: res.length }
  };
}

/* ---------- what's sold: adding up, and what's over the limit ---------- */
export function zeroUse() { return { residents: 0, beds: 0, meals: 0, sat: 0, sun: 0, both: 0, exp: slots(expSlots()).map(function () { return 0; }), exp2: slots(expSlots()).map(function () { return 0; }) }; }
export function addUse(s, u) {
  ['residents', 'beds', 'meals', 'sat', 'sun', 'both'].forEach(function (k) { s[k] = (s[k] || 0) + (+u[k] || 0); });
  s.exp = slots(Math.max(expSlots(s.exp), (u.exp || []).length)).map(function (i) { return ((s.exp || [])[i] || 0) + (+(u.exp || [])[i] || 0); });
  s.exp2 = slots(Math.max(expSlots(s.exp2), (u.exp2 || []).length)).map(function (i) { return ((s.exp2 || [])[i] || 0) + (+(u.exp2 || [])[i] || 0); });
  return s;
}
/* people at the Festival on a day from day passes: that day's passes plus "both days" */
export function dayUsed(s, id) { return (s[id] || 0) + (id === 'sat' || id === 'sun' ? (s.both || 0) : 0); }

/* What each person on a paid order cost, in rupees: their pass (less their share of the
   coupon, which only takes money off passes), plus their meal pass and founder bed.
   Prices come from the order's own lines (what was charged then). Adds up to the order total.
   Returns [{ pass, kind, name, value, adult, cancelled }]: residents, children, day passes. */
export function personValues(rec) {
  var R = TICKETS.resident, M = TICKETS.addons[0], S = TICKETS.addons[1], lines = rec.lines || [];
  function each(test, fallback) { var l = lines.filter(test)[0]; return l ? +l.each : fallback; }
  function isOne(l) { return l.label.indexOf(R.one.label) === 0; }   /* its label starts with R.label too */
  var twoPrice = each(function (l) { return l.label.indexOf(R.label) === 0 && !isOne(l); }, R.early), onePrice = each(isOne, R.one.early);
  var meal = each(function (l) { return l.label === M.label; }, M.price), bed = each(function (l) { return l.label === S.label; }, S.price);
  var dayPrice = {};
  TICKETS.festival.forEach(function (f) { dayPrice[f.id] = each(function (l) { return l.label === 'Festival · ' + f.label; }, f.price); });
  function extra(x) { return (x.meal ? meal : 0) + (x.stay ? bed : 0); }
  var out = rec.residents.map(function (x) { return { x: x, kind: 'resident', pass: oneStudio(x) ? onePrice : twoPrice, extra: extra(x) }; })
    .concat(rec.children.map(function (x) { return { x: x, kind: 'child', pass: 0, extra: extra(x) }; }))
    .concat(rec.dayPasses.map(function (x) { return { x: x, kind: 'day', pass: dayPrice[x.day] || 0, extra: 0 }; }));
  /* the discount is shared by the passes it came off: Resident Passes for coupons from the
     Airtable table (on: 'residents'), all passes for older orders */
  var onRes = rec.coupon && rec.coupon.on === 'residents';
  function shares(o) { return !onRes || o.kind === 'resident'; }
  var passes = out.reduce(function (s, o) { return s + (shares(o) ? o.pass : 0); }, 0), disc = +rec.discount || 0;
  out.forEach(function (o) { o.value = Math.round((o.pass + o.extra - (passes && shares(o) ? disc * o.pass / passes : 0)) * 100) / 100; });
  /* rounding: put the odd paise on the first person who paid something */
  var diff = Math.round((rec.total - out.reduce(function (s, o) { return s + o.value; }, 0)) * 100) / 100;
  var first = out.filter(function (o) { return o.value > 0; })[0];
  if (first && Math.abs(diff) < 1) first.value = Math.round((first.value + diff) * 100) / 100;
  return out.map(function (o) { return { pass: o.x.pass, kind: o.kind, name: o.x.name, value: o.value, adult: !!o.x.adult, cancelled: o.x.cancelled || null }; });
}
/* total: everything paid for, this order included. Lists what this order uses that's now over the limit. */
export function overCaps(total, mine) {
  var out = [], bedCap = TICKETS.addons[1].bedsLeft;
  if (mine.beds && total.beds > bedCap) out.push('Founder beds oversold: ' + total.beds + ' of ' + bedCap + '.');
  var rs = residentSeats();
  if (mine.residents && total.residents > rs.total) out.push('Resident passes oversold: ' + total.residents + ' of ' + rs.total + (rs.fixed ? ' (the set limit, residentPasses in tickets-config.js).' : ' (the smaller of ' + rs.am + ' morning and ' + rs.pm + ' afternoon seats).'));
  TICKETS.experiments.forEach(function (e, i) {
    if (!(mine.exp || [])[i]) return;
    if (expSlot(i + 1) !== 'both') { if ((total.exp || [])[i] > e.cap) out.push(expName(e) + ' oversold: ' + total.exp[i] + ' of ' + e.cap + '.'); return; }
    SLOTS.forEach(function (s) { var t = seatsTaken(total, i + 1, s), c = capIn(i + 1, s); if (t > c) out.push(expName(e) + ' (' + SLOT[s].label.toLowerCase() + 's) oversold: ' + t + ' of ' + c + '.'); });
  });
  TICKETS.festival.forEach(function (f) {
    if (f.cap == null || (f.id !== 'sat' && f.id !== 'sun')) return;
    if ((mine[f.id] || mine.both) && dayUsed(total, f.id) > f.cap) out.push('Festival passes for ' + f.label + ' oversold: ' + dayUsed(total, f.id) + ' of ' + f.cap + '.');
  });
  return out;
}

/* what the confirmation page shows (no dates of birth, no phone numbers) */
export function summary(rec) {
  var exps = TICKETS.experiments, days = {};
  TICKETS.festival.forEach(function (f) { days[f.id] = f.label; });
  return {
    ref: rec.ref, paidAt: rec.paidAt, paymentId: rec.paymentId, test: !!rec.test,
    buyer: { name: rec.buyer.name, email: rec.buyer.email },
    lines: rec.lines, discount: rec.discount, coupon: rec.coupon ? rec.coupon.label : null, total: rec.total,
    residents: rec.residents.map(function (r) { var e = exps[r.experiment - 1], e2 = exps[r.experiment2 - 1];
      var no = TICKETS.residency.notChosen, free = oneStudio(r) && (e || e2) ? '' : no;   /* '' = the free half of a one-studio pass */
      return { name: r.name, email: r.email, studios: oneStudio(r) ? 1 : 2, experiment: e ? expName(e) : free, experiment2: e2 ? expName(e2) : free, meal: r.meal, stay: r.stay }; }),
    children: rec.children.map(function (k) { return { name: k.name, meal: k.meal, stay: k.stay }; }),
    dayPasses: rec.dayPasses.map(function (d) { return { day: d.day, dayLabel: days[d.day] || d.day, name: d.name, email: d.email }; })
  };
}
