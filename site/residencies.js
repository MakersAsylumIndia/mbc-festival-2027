/* The Studio Experiments as they are now, from the Airtable table "Live residencies"
   (through /.netlify/functions/residencies). Pages call MBC_RESIDENCIES(function (d) { ... }):
     d.list  live residencies with everything the website shows (photos, leads, seats taken)
     d.all   every residency that isn't a draft: { n, label, live }
   d is null when the list can't be loaded (no server, e.g. a local preview); the page then
   keeps the list in tickets-config.js.
   Also updates MBC_TICKETS.experiments in place, so experiments[n - 1] is residency number n
   (live: false for hidden ones), with seats taken and its slot ('am' Morning, 'pm' Afternoon, 'both'
   for one that runs twice: taken = its morning group, taken2 its afternoon group). */
(function (root) {
  var waiting = [], data;
  /* What visitors see. Airtable's No. (n) never changes and stays behind the scenes (bookings,
     seats, check-in, ?exp= links). On the pages each one shows instead:
       num   1, 2, 3… in order: the live ones (by No.), then the coming-soon ones
       slug  one word for its address: its Web link in Airtable if set, else the first word of
             its name (experiments.html#skateboarder); a clash gets its number added (#clay-5)
     Old addresses with the No. (experiments.html#10) still open the right one. */
  /* the first real word of the name: "Build your own hardware synthesizer" -> build */
  function wordOf(name) {
    var w = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/)
      .filter(function (x) { return x && !/^(the|a|an|and|of|for|with|in|on|to|your|our|my)$/.test(x); });
    return w[0] || '';
  }
  function label(d) {
    var seen = {}, k = 0, live = d.list.slice().sort(function (a, b) { return a.n - b.n; }), soon = (d.upcoming || []).slice().sort(function (a, b) { return a.n - b.n; });
    var all = live.concat(soon);
    function take(e, s) { if (/^\d+$/.test(s)) s = 'no' + s; if (seen[s]) s += '-' + e.num; seen[s] = 1; e.slug = s; }   /* never just digits (old No. links), never twice */
    all.forEach(function (e) { e.num = ++k; e.slug = ''; });
    /* the Web links the team chose first, so an automatic word never takes one of them */
    all.forEach(function (e) { if (/^[a-z0-9][a-z0-9-]{0,39}$/.test(e.link || '')) take(e, e.link); });
    all.forEach(function (e) { if (!e.slug) take(e, wordOf(e.name) || 'experiment'); });
  }
  root.MBC_RESIDENCIES = function (cb) { if (data !== undefined) cb(data); else waiting.push(cb); };
  function done(d) {
    if (data !== undefined) return;
    data = d && Array.isArray(d.list) ? d : null;
    if (data) label(data);
    if (data && root.MBC_TICKETS) {
      var x = root.MBC_TICKETS.experiments, by = {}, max = 0;
      (data.all || []).forEach(function (e) { by[e.n] = { n: e.n, name: e.label, theme: '', cap: 0, taken: 0, live: false }; if (e.n > max) max = e.n; });
      data.list.forEach(function (e) { by[e.n] = { n: e.n, name: e.name, theme: e.theme || '', cap: e.cap, cap2: e.cap2 || e.cap, taken: e.taken, taken2: e.taken2 || 0, live: true, slot: e.slot || '', teens: !!e.teens }; if (e.n > max) max = e.n; });
      x.length = 0;
      for (var n = 1; n <= max; n++) x.push(by[n] || { n: n, name: 'Residency ' + n, theme: '', cap: 0, taken: 0, live: false });
    }
    waiting.splice(0).forEach(function (cb) { try { cb(data); } catch (e) { setTimeout(function () { throw e; }); } });
  }
  setTimeout(function () { done(null); }, 6000);
  fetch('/.netlify/functions/residencies', { headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok && (r.headers.get('content-type') || '').indexOf('json') >= 0 ? r.json() : null; })
    .then(done, function () { done(null); });
})(this);
