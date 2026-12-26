/* The festival programme, day by day, and the daily rhythm of a Studio Experiment day.
   One file for every page that shows it: programme.html (everyone), pass.html (people with a
   pass, only their own days) and team.html (the team: every day, with venues).

   Source: Richa's "Festival Agenda" (the only reference for the agenda). Times are proposals
   and may still move: change them here and every page follows.

   Who sees what:
     days[].for     which views show the day: 'public', 'resident' (Resident pass and children),
                    'day' (Festival day pass), 'team'
     slots[].for    'res' = residents only (day-pass holders don't see it; the public page marks it)
     slots[].where  the venue. Venues are still being confirmed, so only the team sees them
                    (VENUES_FOR below). Add 'resident' there once they're final.
   Sun 17 Jan (arrival, opening ceremony + welcome dinner) is only for residents and the team, never on the public page.
   Mon–Fri every resident does two Studio Experiments: one every morning (9 AM–1 PM), one every afternoon (2:30–6:30 PM): 4 hours a day, 20 hours each. */
(function (root) {
  var VENUES_FOR = ['team'];

  var FLOW = [
    { t: '06:30', what: 'Move', note: 'Hike, yoga or meditation', kind: 'move' },
    { t: '07:30', what: 'Community breakfast', note: 'We name a spot, everyone meets there and buys their own', kind: 'meal' },
    { t: '09:00', what: 'Morning Studio Experiment', note: 'Your first Studio Experiment, 4 hours', kind: 'studio' },
    { t: '13:00', what: 'Community lunch', note: 'Meet at the day\'s spot and buy your own. Three-minute show-and-tell per studio', kind: 'meal' },
    { t: '14:30', what: 'Afternoon Studio Experiment', note: 'Your second Studio Experiment, 4 hours', kind: 'studio' },
    { t: '18:30', what: 'Free time', note: 'Wander, rest, or keep building', kind: 'move' },
    { t: '19:00', what: 'Evening social', note: 'One shared plan, every studio invited', kind: 'social' },
    { t: '20:00', what: 'Dinner', note: 'Community dinner or a free night', kind: 'meal' }
  ];
  var FLOW_END = '22:00';

  var ALL = ['public', 'resident', 'day', 'team'], RES = ['public', 'resident', 'team'];
  function studios(am, pm) {
    return [{ t: '09:00', end: '13:00', what: 'Morning Studio Experiment', note: am, kind: 'studio' },
            { t: '14:30', end: '18:30', what: 'Afternoon Studio Experiment', note: pm, kind: 'studio' }];
  }
  var DAYS = [
    { date: '2027-01-17', title: 'Arrivals + opening ceremony', icon: 'home', tag: 'pre', for: ['resident', 'team'], slots: [
      { t: '18:00', what: 'Opening ceremony + welcome dinner', note: 'The festival opens: studio intros, then a long-table dinner', where: 'Maker\'s Asylum Backyard', kind: 'social' }] },
    { date: '2027-01-18', title: 'Studio Experiments · day 1', icon: 'cut', tag: 'res', for: RES, slots: [
      { t: '06:30', what: 'Sunrise hike', note: 'Welcome hike, everyone together', where: 'Beatroute', kind: 'move' }].concat(
      studios('Meet your morning studio: the brief and materials', 'Meet your afternoon studio: the brief and materials'), [
      { t: '19:30', what: 'Studio dinners', note: 'Host studios host their residents', kind: 'meal' }]) },
    { date: '2027-01-19', title: 'Studio Experiments · day 2', icon: 'wrench', tag: 'res', for: RES, slots: [
      { t: '06:30', what: 'Yoga', note: 'Gentle flow', where: 'Nirav\'s', kind: 'move' }].concat(
      studios('First builds', 'First builds'), [
      { t: '19:00', what: 'Pickle social', note: 'Mixed-studio doubles', where: 'Solene', kind: 'social' }]) },
    { date: '2027-01-20', title: 'Studio Experiments · day 3', icon: 'chip', tag: 'res', for: RES, slots: [
      { t: '06:30', what: 'Meditation', note: 'Midweek reset', where: 'Mabel House', kind: 'move' }].concat(
      studios('Build, test, break, repeat', 'Build, test, break, repeat'), [
      { t: '19:30', what: 'Community dinner', note: 'Dinner roulette seating', where: 'Mhambrey', kind: 'meal' }]) },
    { date: '2027-01-21', title: 'Studio Experiments · day 4', icon: 'gear', tag: 'res', for: RES, slots: [
      { t: '06:30', what: 'Neighbourhood walk', note: 'Walk the neighbourhood', where: 'Teen Manus', kind: 'move' }].concat(
      studios('Build toward demo day', 'Build toward demo day'), [
      { t: '19:00', what: 'Pub quiz', note: 'Teams of one resident per studio', where: 'Olaulim Backyard', kind: 'social' }]) },
    { date: '2027-01-22', title: 'Studio Experiments · day 5', icon: 'bulb', tag: 'res', for: RES, slots: [
      { t: '06:30', what: 'Yoga', note: 'Open to arriving Maker Alliance delegates', where: 'Ilka', kind: 'move' }].concat(
      studios('Finish up and get ready for demo day', 'Finish up and get ready for demo day. Maker Alliance delegates arrive'), [
      { t: '19:30', end: 'late', what: 'Alliance welcome dinner + club', note: 'Dinner, then on to the club', where: 'Bincas Club', kind: 'social' }]) },
    { date: '2027-01-23', title: 'The Festival · day 1', icon: 'tent', tag: 'fest', for: ALL, slots: [
      { t: '06:30', what: 'Meditation', note: 'Morning reset', where: 'Mabel House', kind: 'move', for: 'res' },
      { t: '10:00', end: '18:00', what: 'Maker market, workshops + round tables', note: 'Maker Alliance delegates work on solutions and draft the charter', kind: 'fest' },
      { t: '19:00', end: 'late', what: 'Live gig + after-party', note: 'Music to close the first festival day', where: 'TBC', kind: 'music' }] },
    { date: '2027-01-24', title: 'The Festival · day 2', icon: 'trophy', tag: 'fest', for: ALL, slots: [
      { t: '06:30', what: 'Closing circle', note: 'The residents\' last morning together', where: 'Lighthaven', kind: 'move', for: 'res' },
      { t: '10:00', end: '17:00', what: 'Demo day, talks + panels', note: 'Every Studio Experiment shows what it made', kind: 'talk' },
      { t: '18:00', what: 'Maker Awards + farewell dinner', note: 'The Maker Awards and the Maker Alliance charter, then the farewell community dinner', kind: 'award' }] },
    { date: '2027-01-25', title: 'Check-out', icon: 'home', tag: 'post', for: ['team'], slots: [
      { t: '', what: 'Founder bed check-out', note: 'Founder-bed guests check out (scanner: BED OUT)', kind: 'bed' }] }
  ];
  /* community breakfast and lunch: the team names a place and everyone meets there. Not part of any pass:
     people pay for their own food, and the festival sells none. Shown to residents and the team */
  var MEALS = [
    { t: '07:30', what: 'Community breakfast', note: 'We name a spot, everyone meets there and buys their own', kind: 'meal', meal: true },
    { t: '13:00', what: 'Community lunch', note: 'Meet at the day\'s spot and buy your own. Three-minute show-and-tell per studio', kind: 'meal', meal: true }
  ];
  var MEAL_DAYS = ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24'];

  var KIND_ICON = { move: 'walk', meal: 'food', studio: 'wrench', social: 'users', fest: 'store', music: 'music', talk: 'mic', award: 'trophy', bed: 'home' };
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n) { var K = root.MBC_KIT; return K ? K.ic(n) : ''; }
  function min(t) { if (!t || t === 'late') return t === 'late' ? 27 * 60 : null; var p = t.split(':'); return +p[0] * 60 + +p[1]; }
  /* 06:30 → 6:30 AM */
  function clock(t) {
    if (!t) return '';
    if (t === 'late') return 'late';
    var p = t.split(':'), h = +p[0], m = p[1], ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12;
    return h + (m === '00' ? '' : ':' + m) + ' ' + ap;
  }
  function span(s) {
    if (!s.t) return 'All day';
    if (!s.end) return clock(s.t);
    var a = clock(s.t), b = clock(s.end);
    if (s.end !== 'late' && a.slice(-2) === b.slice(-2)) a = a.slice(0, -3);
    return a + '–' + b;
  }
  function parts(date) { var d = new Date(date + 'T00:00:00Z'); return { dow: d.getUTCDay(), d: d.getUTCDate(), m: d.getUTCMonth() }; }
  function short(date) { var p = parts(date); return DOW[p.dow] + ' ' + p.d; }
  function long(date) { var p = parts(date); return DOW_LONG[p.dow] + ' ' + p.d + ' January'; }

  /* India time. ?today=2027-01-19&now=10:15 on the address lets the team try the views before the festival. */
  function override(k) { try { return new URLSearchParams(location.search).get(k); } catch (e) { return null; } }
  function today() {
    var o = override('today'); if (/^\d{4}-\d\d-\d\d$/.test(o || '')) return o;
    return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  }
  function nowMin() {
    var o = override('now'); if (/^\d\d:\d\d$/.test(o || '')) return min(o);
    var d = new Date(Date.now() + 5.5 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
  /* when a day starts, India time, as a Date (for a countdown) */
  function startOf(day) {
    var first = day.slots.filter(function (s) { return s.t; })[0];
    var t = first ? first.t : '00:00';
    if (day.tag === 'fest' && first && first.for === 'res') t = '10:00';
    return new Date(day.date + 'T' + t + ':00+05:30');
  }

  /* the days (and slots) one kind of viewer sees */
  function view(who) {
    var venues = VENUES_FOR.indexOf(who) >= 0;
    return DAYS.filter(function (d) { return d.for.indexOf(who) >= 0; }).map(function (d) {
      var slots = d.slots.filter(function (s) { return who !== 'day' || s.for !== 'res'; });
      if ((who === 'resident' || who === 'team') && MEAL_DAYS.indexOf(d.date) >= 0) slots = slots.concat(MEALS);
      slots = slots.map(function (s) { var c = Object.assign({}, s); if (!venues) delete c.where; return c; })
        .sort(function (a, b) { return (min(a.t) || 0) - (min(b.t) || 0); });
      return Object.assign({}, d, { slots: slots, short: short(d.date), long: long(d.date) });
    });
  }

  /* which slot is on now, and which is next (only on today's date) */
  function mark(day) {
    if (day.date !== today()) return {};
    var now = nowMin(), on = -1, next = -1, s = day.slots;
    for (var i = 0; i < s.length; i++) {
      var a = min(s[i].t); if (a == null) continue;
      var b = s[i].end ? min(s[i].end) : (function () { for (var j = i + 1; j < s.length; j++) { var x = min(s[j].t); if (x != null && x > a) return x; } return a + 120; })();
      if (now >= a && now < b) on = i;
      if (a > now && next < 0) next = i;
    }
    return { on: on, next: next };
  }

  function tag(d) {
    return d.tag === 'fest' ? '<span class="chip y">The Festival · day pass</span>' :
      d.tag === 'res' ? '<span class="chip">Studio Experiments · residents</span>' :
      d.tag === 'pre' ? '<span class="chip o">Residents · arrival</span>' : '<span class="chip o">Team only</span>';
  }
  /* one day, every slot. o.publicNote: on the public page, mark residents-only slots */
  function dayHTML(d, o) {
    o = o || {};
    var m = o.noMarks ? {} : mark(d);
    return '<ol class="pg-sl">' + d.slots.map(function (s, i) {
      var st = i === m.on ? ' on' : i === m.next ? ' nx' : '';
      return '<li class="k-' + s.kind + st + '"><span class="pg-t">' + esc(span(s)) + '</span><span class="pg-i">' + ic(KIND_ICON[s.kind] || 'star') + '</span>' +
        '<span class="pg-w"><b>' + esc(s.what) + (i === m.on ? ' <em class="pg-now">Now</em>' : i === m.next ? ' <em class="pg-nx">Next</em>' : '') +
        (s.for === 'res' && o.publicNote ? ' <em class="pg-r">Residents</em>' : '') + '</b>' +
        (s.note ? '<small>' + esc(s.note) + '</small>' : '') + (s.where ? '<small class="pg-v">' + ic('pin') + esc(s.where) + '</small>' : '') + '</span></li>';
    }).join('') + '</ol>';
  }
  /* one day in one line: the highlights, no meals */
  function lineHTML(d) {
    return d.slots.filter(function (s) { return !s.meal; }).map(function (s) {
      return '<span><b>' + esc(s.t ? clock(s.t) : '') + '</b> ' + esc(s.what) + '</span>';
    }).join('');
  }
  /* the daily rhythm, as a strip in proportion to time */
  function flowHTML() {
    return '<ol class="pf">' + FLOW.map(function (f, i) {
      var end = i + 1 < FLOW.length ? FLOW[i + 1].t : FLOW_END, d = min(end) - min(f.t);
      return '<li class="k-' + f.kind + '" style="--d:' + d + '"><span class="pf-t">' + esc(clock(f.t)) + '</span><b>' + esc(f.what) + '</b><small>' + esc(f.note) + '</small></li>';
    }).join('') + '</ol>';
  }

  /* the public programme page: the daily rhythm, the strip of days and every public day.
     programme.html draws it in the browser, and netlify/tools/bake-programme.mjs writes the same HTML
     into the page itself, so search engines and AI tools that don't run JavaScript still read the
     week. today: '' when baking (no TODAY marks). */
  function publicPage(today) {
    var days = view('public');
    var strip = '<a href="#rhythm" data-id="rhythm">Rhythm</a>' + days.map(function (d) {
      return '<a href="#d' + d.date.slice(-2) + '" data-id="d' + d.date.slice(-2) + '" class="' + (d.tag === 'fest' ? 'fest' : '') + (d.date === today ? ' tod' : '') + '">' + d.short + (d.date === today ? ' · today' : '') + '</a>';
    }).join('');
    var all = days.map(function (d, i) {
      var id = 'd' + d.date.slice(-2), now = d.date === today;
      return '<section class="pg-day' + (d.tag === 'fest' ? ' fest' : '') + (now ? ' tod' : '') + '" id="' + id + '" aria-labelledby="' + id + 'T">' +
        '<div class="pg-dh"><span class="pg-big u">' + d.short + '</span>' +
          '<span class="kick">' + d.long + (now ? ' · today' : '') + '</span>' +
          '<h2 class="u" id="' + id + 'T">' + esc(d.title) + '</h2>' + tag(d) +
          (d.tag === 'fest' ? '<a class="btn y sm" href="tickets.html">Get a day pass ' + ic('arrow') + '</a>' : i === 0 ? '<a class="btn sm" href="experiments.html">See the Studio Experiments ' + ic('arrow') + '</a>' : '') + '</div>' +
        '<div class="pg-db">' + dayHTML(d, { publicNote: true, noMarks: !today }) +
          (d.tag === 'res' ? '<p class="pg-plus">' + ic('food') + 'Plus community breakfast from 7:30 AM and lunch at 1 PM: we name a spot, everyone meets there and buys their own.</p>' : '') + '</div></section>';
    }).join('');
    return { days: days, flow: flowHTML(), strip: strip, all: all };
  }

  root.MBC_PROGRAMME = { publicPage: publicPage, days: DAYS, flow: FLOW, view: view, today: today, nowMin: nowMin, startOf: startOf, mark: mark,
    dayHTML: dayHTML, lineHTML: lineHTML, flowHTML: flowHTML, tag: tag, short: short, long: long, clock: clock, span: span, venuesFor: VENUES_FOR };
})(this);
