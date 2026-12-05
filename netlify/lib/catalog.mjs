/* The Studio Experiments (residencies) on the website, copied from the Airtable table
   "Live residencies". The team sets a residency up there (often from an application in
   "Residency applications") and switches Status to Live; this file copies the table into
   Netlify Blobs (config/residencies), and every page and function reads that copy.

   When the copy is refreshed:
     - by reconcile.mjs, every 10 minutes;
     - by residencies.mjs (the list the pages load), when someone opens a page and the copy
       is more than 3 minutes old.
   So a change in Airtable shows on the website within a few minutes.

   Each row's No. (an Airtable autonumber) is its permanent number: seat counts, bookings and
   the studio check-in all use it. A row that disappears from Airtable is kept here as not
   live, so nobody's booking loses its name.

   Photos: Airtable's attachment links stop working after a few hours, so the website never
   shows them directly. residency-photo.mjs copies each photo into Blobs (img/<attachment id>)
   the first time it's asked for, and serves it from there. */
import { configured, liveResidencyRows } from './airtable.mjs';
import { getJSON, setJSON, takeLock, dropLock, useResidencies } from './store.mjs';

var KEY = 'config/residencies';
var PINS = [[150, 95], [470, 95], [120, 260], [505, 225], [360, 325], [300, 190], [230, 330], [420, 260], [260, 80], [540, 330]];

export function photoUrl(id) { return '/residency-photo/' + id; }

/* "Name — role" per line */
function leadsOf(text) {
  return String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 6).map(function (l) {
    var m = l.split(/\s+[—–-]\s+/);
    return { name: m[0].trim(), role: m.slice(1).join(' — ').trim() };
  });
}
function lines(text) { return String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 12); }
/* web links, one per line or comma: only https:// ones reach the page (bare ones get https://) */
export function links(text) {
  return String(text || '').split(/[\s,]+/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
    if (!/^[a-z]+:/i.test(l)) l = 'https://' + l;
    try { var u = new URL(l); return u.protocol === 'https:' && u.hostname.indexOf('.') > 0 ? u.href : null; } catch (e) { return null; }
  }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).slice(0, 6);
}
function num(v, lo, hi) { v = +v; return isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null; }

/* one Airtable row → one entry. Anything left empty falls back to the linked application. */
function entry(r, photos) {
  var live = r.status === 'Live' && !!r.name && r.cap > 0;
  /* only live residencies' photos can be served: a draft's (or its applicant's) stay private */
  function keep(list) { if (live) list.forEach(function (p) { photos[p.id] = { url: p.url, large: p.large, type: p.type, size: p.size }; }); return list; }
  var pics = keep(r.photos.length ? r.photos : r.appPhotos).slice(0, 10);
  var face = keep(r.hostPhoto.length ? r.hostPhoto : r.appHostPhoto)[0];
  var leads = leadsOf(r.leads);
  if (!leads.length && r.appHost) leads = r.appHost.split(/,\s*/).filter(Boolean).map(function (n) { return { name: n, role: '' }; });
  if (face && leads[0]) leads[0].photo = photoUrl(face.id);
  var pin = PINS[(r.n - 1) % PINS.length];
  var name = r.name || 'Residency ' + r.n;
  /* the studio it happens in: name, description, facilities and photos only (never its address or contact) */
  var studio = null;
  if (r.studioName || r.studioDesc || (r.studioFac || []).length || (r.studioPhotos || []).length) {
    studio = { name: r.studioName || '', desc: r.studioDesc || '', facilities: (r.studioFac || []).slice(0, 20),
      photos: keep(r.studioPhotos || []).slice(0, 10).map(function (p) { return photoUrl(p.id); }) };
  }
  return {
    n: r.n, rec: r.rec, name: name, theme: r.theme, cap: r.cap, status: r.status, live: live,
    show: {
      host: r.venue, km: r.km, icon: r.icon || 'wrench', desc: r.desc || r.appAbout || '', leads: leads, prereq: r.prereq, bring: lines(r.bring),
      outcome: r.outcome || r.appOutcome || '', bio: r.bio || r.appBio || '', links: links(r.links || r.appLinks), studio: studio,
      image: pics[0] ? photoUrl(pics[0].id) : '', imageAlt: r.alt || '', gallery: pics.map(function (p) { return photoUrl(p.id); }),
      x: num(r.x, 0, 600) != null ? num(r.x, 0, 600) : pin[0], y: num(r.y, 0, 400) != null ? num(r.y, 0, 400) : pin[1]
    }
  };
}

/* read Airtable now and save the copy. Throws if Airtable can't be read (the old copy stays). */
export async function refreshResidencies() {
  var rows = await liveResidencyRows();
  /* an empty table is far more likely a mistake (or a bad answer) than the real state: keep the last list */
  if (!rows.length) throw new Error('the Live residencies table came back empty; keeping the last list');
  var old = (await getJSON(KEY)) || { list: [] }, by = {}, photos = {}, list = [];
  rows.forEach(function (r) { by[r.n] = r; });
  var max = Math.max.apply(null, [0, old.list.length].concat(rows.map(function (r) { return r.n; })));
  for (var n = 1; n <= max; n++) {
    if (by[n]) list.push(entry(by[n], photos));
    else if (old.list[n - 1]) list.push(Object.assign({}, old.list[n - 1], { live: false, status: 'Removed' }));
    else list.push({ n: n, rec: null, name: 'Residency ' + n, theme: '', cap: 0, status: 'Removed', live: false, show: {} });
  }
  var c = { at: Date.now(), list: list, photos: photos };
  await setJSON(KEY, c);
  useResidencies(list);
  return c;
}

/* the saved copy, refreshed first if it's older than maxAge (one refresh at a time) */
export async function residencies(maxAge) {
  var c = await getJSON(KEY);
  if (configured() && (!c || Date.now() - c.at > maxAge)) {
    var lock = await takeLock('lock/catalog', 30e3, 50);
    if (lock) {
      try { c = await refreshResidencies(); }
      catch (e) { console.error('Live residencies refresh failed: ' + e.message); }
      finally { await dropLock(lock); }
    }
  }
  if (c) useResidencies(c.list);
  return c;
}
