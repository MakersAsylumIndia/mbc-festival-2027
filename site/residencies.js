/* The Studio Experiments as they are now, from the Airtable table "Live residencies"
   (through /.netlify/functions/residencies). Pages call MBC_RESIDENCIES(function (d) { ... }):
     d.list  live residencies with everything the website shows (photos, leads, seats taken)
     d.all   every residency that isn't a draft: { n, label, live }
   d is null when the list can't be loaded (no server, e.g. a local preview); the page then
   keeps the list in tickets-config.js.
   Also updates MBC_TICKETS.experiments in place, so experiments[n - 1] is residency number n
   (live: false for hidden ones), with seats taken and its slot ('am' Morning, 'pm' Afternoon). */
(function (root) {
  var waiting = [], data;
  /* What visitors see. Airtable's No. (n) never changes and stays behind the scenes (bookings,
     seats, check-in, ?exp= links). On the pages each one shows instead:
       num   1, 2, 3… in order: the live ones (by No.), then the coming-soon ones
       slug  a short address from its name, e.g. experiments.html#skateboarder-automata
     Old addresses with the No. (experiments.html#10) still open the right one. */
  function slugOf(name) {
    var w = String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' ').split(/[^a-z0-9]+/)
      .filter(function (x) { return x && !/^(and|the|of|a|an|for|with|in|on)$/.test(x); }), s = '';
    for (var i = 0; i < w.length; i++) { if (s && (s + '-' + w[i]).length > 30) break; s = s ? s + '-' + w[i] : w[i]; }
    return s;
  }
  function label(d) {
    var seen = {}, k = 0, live = d.list.slice().sort(function (a, b) { return a.n - b.n; }), soon = (d.upcoming || []).slice().sort(function (a, b) { return a.n - b.n; });
    live.concat(soon).forEach(function (e) {
      e.num = ++k;
      var s = slugOf(e.name) || 'experiment';
      if (/^\d+$/.test(s) || seen[s]) s += '-' + e.n;   /* never just digits (those are old No. links), never twice */
      seen[s] = 1; e.slug = s;
    });
  }
  root.MBC_RESIDENCIES = function (cb) { if (data !== undefined) cb(data); else waiting.push(cb); };
  function done(d) {
    if (data !== undefined) return;
    data = d && Array.isArray(d.list) ? d : null;
    if (data) label(data);
    if (data && root.MBC_TICKETS) {
      var x = root.MBC_TICKETS.experiments, by = {}, max = 0;
      (data.all || []).forEach(function (e) { by[e.n] = { n: e.n, name: e.label, theme: '', cap: 0, taken: 0, live: false }; if (e.n > max) max = e.n; });
      data.list.forEach(function (e) { by[e.n] = { n: e.n, name: e.name, theme: e.theme || '', cap: e.cap, taken: e.taken, live: true, slot: e.slot || '', teens: !!e.teens }; if (e.n > max) max = e.n; });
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
