/* =====================================================================
   CHECK-IN RULES for the team scanner. One copy, used twice:
   - the team scanner page (team.html) uses it to show only the checkpoints
     open on a day, and to pick the day and checkpoint by itself during the event,
   - the server (netlify/lib/checkin.mjs) uses it to decide whether a scan is valid.
   The checkpoints themselves (days, times) are in tickets-config.js.
   ===================================================================== */
(function (root) {
  function make(T) {
    var R = {};
    R.point = function (id) { return T.checkpoints.filter(function (c) { return c.id === id; })[0] || null; };
    R.daysOf = function (c) { return c.days || T.days; };

    /* every day the scanner is used, first to last (17–25 Jan) */
    R.allDays = function () {
      var seen = {};
      T.checkpoints.forEach(function (c) { R.daysOf(c).forEach(function (d) { seen[d] = true; }); });
      return Object.keys(seen).sort();
    };
    R.pointsOn = function (day) { return T.checkpoints.filter(function (c) { return R.daysOf(c).indexOf(day) >= 0; }); };

    /* the checkpoint for this day and time ('HH:MM', India time), or null */
    R.autoPoint = function (day, hhmm) {
      for (var i = 0; i < T.autoOrder.length; i++) {
        var c = R.point(T.autoOrder[i]);
        if (c && c.at && R.daysOf(c).indexOf(day) >= 0 && (!c.autoDays || c.autoDays.indexOf(day) >= 0) && hhmm >= c.at[0] && hhmm < c.at[1]) return c;
      }
      return null;
    };

    R.expLabel = function (n) { var e = T.experiments[n - 1]; return e ? (e.theme ? e.name + ' · ' + e.theme : e.name) : ''; };

    /* the days a pass is good for (activities, The Festival) */
    R.passDays = function (p) { return p.kind === 'day' ? (T.festivalDays[p.day] || []) : p.kind === 'role' ? (p.days || []).slice() : T.days.slice(); };

    /* Is this pass OK at this checkpoint on this day? Doesn't look at what's been marked.
       p: { kind: resident|child|day|role, day (day passes: sat|sun|both), stay, experiment, expN (the morning residency's
            number), experiment2, expN2 (the afternoon one),
            days and exps (role passes: the dates it covers, the Studio Experiments they host),
            attend, attendSlot (hosts: the one they attend for free) }
       exp: for studio attendance, the number of the studio the team member is at.
       Returns { error } or { valid, reason, note, point, key } where
       key says what "already marked" means: per day (studios: per morning or afternoon), or once in the whole event. */
    R.judge = function (p, pointId, day, exp) {
      var c = R.point(pointId);
      if (!c) return { error: 'Pick what you\'re scanning for.' };
      if (R.daysOf(c).indexOf(day) < 0) return { error: c.label + ' isn\'t open on this day.' };
      var r = { point: c, valid: true, key: (c.once ? 'event' : day) + '/' + c.id };
      if (c.bed) {
        if (!p.stay) { r.valid = false; r.reason = 'No founder bed on this pass.'; }
      } else if (c.studio) {
        var want = R.expLabel(Number(exp));
        if (!want) return { error: 'Pick the studio you\'re at.' };
        /* once per morning and once per afternoon: the key carries the studio's slot */
        var se = (T.experiments[Number(exp) - 1] || {}).slot, slot = se === 'pm' ? 'pm' : 'am';
        /* a residency in both slots (Slot "Both"): the resident's own group, else the time of day (from 2 PM IST, afternoon) */
        if (se === 'both') slot = p.attend === Number(exp) ? p.attendSlot : p.expN2 === Number(exp) ? 'pm' : p.expN === Number(exp) ? 'am' : new Date(Date.now() + 5.5 * 3600e3).getUTCHours() >= 14 ? 'pm' : 'am';
        r.point = Object.assign({}, c, { label: c.label + ' · ' + want, slot: slot });
        r.key = day + '/' + c.id + '-' + slot;
        if (p.kind === 'day') { r.valid = false; r.reason = 'Day passes are for The Festival only.'; }
        else if (p.kind === 'child') { r.valid = false; r.reason = 'Children come with their adult; they aren\'t booked into a studio.'; }
        else if (p.kind === 'role') { if (p.attend === Number(exp)) r.note = 'A host here on their free residency.'; else if ((p.exps || []).indexOf(Number(exp)) < 0) { r.valid = false; r.reason = (p.exps || []).length ? 'Hosts ' + p.exps.map(R.expLabel).join(', ') + (p.attend ? ' and attends ' + R.expLabel(p.attend) : '') + ', not this one.' : 'Not a host of this studio.'; } }
        else {
          var am = p.expN ? p.expN === Number(exp) : p.experiment === want, pm = p.expN2 ? p.expN2 === Number(exp) : !!p.experiment2 && p.experiment2 === want;
          if (!am && !pm) {
            var mine = [(p.expN && R.expLabel(p.expN)) || p.experiment, (p.expN2 && R.expLabel(p.expN2)) || p.experiment2].filter(Boolean);
            r.valid = false; r.reason = 'Booked for ' + (mine.length ? mine.join(' and ') : 'no studio') + ', not this one.';
          }
        }
      } else {
        if (R.passDays(p).indexOf(day) < 0) { r.valid = false; r.reason = p.kind === 'day' ? 'This day pass isn\'t for this day.' : 'Not valid on this day.'; }
        else if (c.id === 'entry' && p.kind === 'role') r.note = (p.roles || []).join(' + ') + ': free pass.';
        else if (c.id === 'entry' && p.kind !== 'day') r.note = 'Residents\' passes cover The Festival.';
      }
      return r;
    };
    return R;
  }
  if (typeof module === 'object' && module.exports) module.exports = make;
  else root.MBC_CHECKIN = make(root.MBC_TICKETS);
})(this);
