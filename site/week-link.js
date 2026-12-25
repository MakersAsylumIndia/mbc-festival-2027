/* The week a visitor puts together on the home page, carried to the tickets page in the link:
     tickets.html?pass=resident&am=8&pm=14&meal=1&bed=1
   studios: 1 for the pass with just one Studio Experiment (then only am or pm is there); left out for two.
   am / pm: the morning and afternoon Studio Experiment (its No. in Airtable), or "later" (decide later).
   meal, bed: 1 when that add-on is ticked. Anything not chosen is left out.
   Only a starting point: the tickets page checks every choice again (seats, ages, beds), and the
   payment server prices the order itself. Used by index.html (link) and tickets.html (read). */
(function (root) {
  function one(v) { v = String(v == null ? '' : v); return v === 'later' ? v : /^[1-9]\d{0,3}$/.test(v) ? +v : ''; }
  var api = {
    link: function (w) {
      var s = 'tickets.html?pass=resident', am = one(w && w.am), pm = one(w && w.pm);
      if (w && w.studios === 1) { s += '&studios=1'; if (am) pm = ''; }
      if (am) s += '&am=' + am;
      if (pm) s += '&pm=' + pm;
      if (w && w.meal) s += '&meal=1';
      if (w && w.bed) s += '&bed=1';
      return s;
    },
    read: function (search) {
      var q = new URLSearchParams(search || ''), n = q.get('studios') === '1' ? 1 : 2, am = one(q.get('am')), pm = one(q.get('pm'));
      return { studios: n, am: am, pm: n === 1 && am ? '' : pm, meal: q.get('meal') === '1', bed: q.get('bed') === '1' };
    }
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MBC_WEEK = api;
})(this);
