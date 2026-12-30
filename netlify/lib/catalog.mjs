/* The Studio Experiments (residencies) on the website, copied from the Airtable table
   "Live residencies". The team sets a residency up there (often from an application in
   "Residency applications") and switches Status to Live; this file copies the table into
   Netlify Blobs (config/residencies), and every page and function reads that copy.

   When the copy is refreshed:
     - by reconcile.mjs, every 10 minutes;
     - by residencies.mjs (the list the pages load), when someone opens a page and the copy
       is more than 15 minutes old.
   So a change in Airtable shows on the website within a few minutes.

   Each row's No. (an Airtable autonumber) is its permanent number: seat counts, bookings and
   the studio check-in all use it. A row that disappears from Airtable is kept here as not
   live, so nobody's booking loses its name.

   Photos: Airtable's attachment links stop working after a few hours, so the website never
   shows them directly. residency-photo.mjs copies each photo into Blobs (img/<attachment id>)
   the first time it's asked for, and serves it from there. Short video clips (MP4, MOV, WebM)
   in the same attachment columns are served the same way and play on the page; YouTube and
   Vimeo links (Video links, else the proposal's) play there too, from YouTube's or Vimeo's player. */
import { configured, liveResidencyRows, coHostsOf, picTag } from './airtable.mjs';
import { getJSON, setJSON, takeLock, dropLock, useResidencies } from './store.mjs';
import FORMS from '../../site/forms-config.js';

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
/* Web link: the one word the team picked for the page address (letters, numbers, hyphens), or '' */
function webWord(t) { var w = String(t || '').trim().toLowerCase().replace(/^#/, ''); return /^[a-z0-9][a-z0-9-]{0,39}$/.test(w) && !/^\d+$/.test(w) ? w : ''; }
function lines(text) { return String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 12); }
/* web links, one per line or comma: only https:// ones reach the page (bare ones get https://) */
export function links(text) {
  return String(text || '').split(/[\s,]+/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
    if (!/^[a-z]+:/i.test(l)) l = 'https://' + l;
    try { var u = new URL(l); return u.protocol === 'https:' && u.hostname.indexOf('.') > 0 ? u.href : null; } catch (e) { return null; }
  }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).slice(0, 6);
}
/* YouTube / Vimeo links, one per line → [{ site, id }] (anything else is left out) */
export function videoLinks(text) {
  var seen = {};
  return String(text || '').split(/[\s,]+/).map(FORMS.videoLink).filter(function (v) {
    if (!v || seen[v.site + v.id]) return false; seen[v.site + v.id] = 1; return true;
  }).slice(0, 4);
}
function clipsOf(list) { return list.map(function (p) { return { src: photoUrl(p.id), type: p.type }; }); }
function num(v, lo, hi) { v = +v; return isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null; }

/* one Airtable row → one entry. Anything left empty falls back to the linked application. */
function entry(r, photos) {
  /* bookable: Live, named, with seats in at least one slot (Morning seats / Afternoon seats) */
  var live = r.status === 'Live' && !!r.name && r.cap > 0 && !!r.slot;
  /* only live residencies' photos can be served: a draft's (or its applicant's) stay private */
  function keep(list) { if (live) list.forEach(function (p) { photos[p.id] = { url: p.url, large: p.large, type: p.type, size: p.size }; }); return list; }
  var pics = keep(r.photos.length ? r.photos : r.appPhotos).slice(0, 10);
  var face = keep(r.hostPhoto.length ? r.hostPhoto : r.appHostPhoto)[0];
  var vids = r.videos || [], clips = clipsOf(keep(vids.length ? vids : r.appVideos || []).slice(0, 6));
  var leads = leadsOf(r.leads), byTeam = leads.length > 0;
  if (!leads.length && r.appHost) leads = r.appHost.split(/,\s*/).filter(Boolean).slice(0, 1).map(function (n) { return { name: n, role: 'Studio Experiment Host' }; });
  if (face && leads[0]) leads[0].photo = photoUrl(face.id);
  /* the co-hosts on the proposal: name, a few lines, links and photo (never their email or phone).
     When the team wrote the Leads, a co-host there (same name) gets their lines and photo.
     A photo the form sent is matched by its file name; photos the team added to Co-host photos
     by hand (any other name) go to the co-hosts without one, in order, when the counts match. */
  var cos = coHostsOf(r.coHosts || '').filter(function (c) { return c.name; }), allPics = r.coHostPhotos || [];
  var tagged = cos.map(function (c) { var tag = 'cohost-' + picTag(c.email) + '-'; return allPics.filter(function (p) { return String(p.name || '').indexOf(tag) === 0; }).slice(-1)[0]; });
  var loose = allPics.filter(function (p) { return String(p.name || '').indexOf('cohost-') !== 0; }), bare = tagged.filter(function (x) { return !x; }).length;
  if (loose.length && loose.length === bare) { var li = 0; tagged = tagged.map(function (x) { return x || loose[li++]; }); }
  cos.forEach(function (c, ci) {
    var pic = tagged[ci] ? keep([tagged[ci]])[0] : null;
    var l = leads.filter(function (x) { return x.name.toLowerCase() === c.name.toLowerCase(); })[0];
    if (!l) { if (byTeam || leads.length >= 6) return; l = { name: c.name, role: 'Co-host' }; leads.push(l); }
    if (pic && !l.photo) l.photo = photoUrl(pic.id);
    if (c.bio && !l.bio) l.bio = c.bio.slice(0, 800);
    var lk = links(c.links); if (lk.length && !l.links) l.links = lk.slice(0, 4);
  });
  var pin = PINS[(r.n - 1) % PINS.length];
  var name = r.name || 'Residency ' + r.n;
  /* the studio it happens in: name, description, facilities and photos only (never its address or contact) */
  var studio = null;
  if (r.studioName || r.studioDesc || (r.studioFac || []).length || (r.studioPhotos || []).length || (r.studioVideos || []).length) {
    studio = { name: r.studioName || '', desc: r.studioDesc || '', facilities: (r.studioFac || []).slice(0, 20),
      photos: keep(r.studioPhotos || []).slice(0, 10).map(function (p) { return photoUrl(p.id); }), videos: clipsOf(keep(r.studioVideos || []).slice(0, 4)) };
  }
  return {
    n: r.n, rec: r.rec, name: name, theme: r.theme, cap: r.cap, cap2: r.slot === 'both' ? (r.cap2 || r.cap) : 0, status: r.status, live: live, slot: r.slot || '', teens: !!r.teens,
    /* Upcoming: shown on the website as coming soon (name, theme, icon, a few lines), not bookable */
    upcoming: !live && r.status === 'Upcoming' && !!r.name,
    studioRec: (r.studios || [])[0] || '', studioName: r.studioName || '', apps: r.apps || [],
    show: {
      slot: r.slot || '', teens: !!r.teens,
      link: webWord(r.webLink), host: r.venue, km: r.km, icon: r.icon || 'wrench', desc: r.desc || r.appAbout || '', leads: leads, prereq: r.prereq, bring: lines(r.bring),
      outcome: r.outcome || r.appOutcome || '', bio: r.bio || r.appBio || '', links: links(r.links || r.appLinks), studio: studio,
      image: pics[0] ? photoUrl(pics[0].id) : '', imageAlt: r.alt || '', gallery: pics.map(function (p) { return photoUrl(p.id); }),
      videos: clips, videoLinks: videoLinks(r.videoLinks || r.appVideoLinks),
      x: num(r.x, 0, 600) != null ? num(r.x, 0, 600) : pin[0], y: num(r.y, 0, 400) != null ? num(r.y, 0, 400) : pin[1]
    }
  };
}

/* Every studio hosts two Studio Experiments: one in the mornings and one in the afternoons, with the
   same seats. Live residencies grouped by their linked studio (Live residencies → studio offer). */
function byStudio(list) {
  var g = {};
  list.forEach(function (e) { if (e.live && e.studioRec) (g[e.studioRec] = g[e.studioRec] || []).push(e); });
  return g;
}
/* each live residency's partner in the same studio, for its page: { n, name, slot } */
function pairUp(list) {
  var g = byStudio(list);
  list.forEach(function (e) { if (e.show) delete e.show.pair; });
  Object.keys(g).forEach(function (k) {
    var am = g[k].filter(function (e) { return e.slot === 'am'; }), pm = g[k].filter(function (e) { return e.slot === 'pm'; });
    if (am.length !== 1 || pm.length !== 1) return;   /* a "Both" residency has the studio to itself: no partner */
    am[0].show.pair = { n: pm[0].n, name: pm[0].name, slot: 'pm' };
    pm[0].show.pair = { n: am[0].n, name: am[0].name, slot: 'am' };
  });
}
/* what's off with the pairing, in words for the team (empty when every studio is a clean pair) */
export function studioProblems(list) {
  var out = [], g = byStudio(list || []);
  function nm(e) { return 'No. ' + e.n + ' ' + e.name; }
  (list || []).forEach(function (e) { if (e.live && !e.studioRec) out.push(nm(e) + ' has no studio linked.'); });
  Object.keys(g).forEach(function (k) {
    var rows = g[k], where = rows[0].studioName || 'One studio';
    /* a residency in both slots (seats in both columns) counts as the studio's morning and afternoon one */
    var am = rows.filter(function (e) { return e.slot === 'am' || e.slot === 'both'; }), pm = rows.filter(function (e) { return e.slot === 'pm' || e.slot === 'both'; });
    if (am.length > 1) out.push(where + ' has ' + am.length + ' morning Studio Experiments (' + am.map(nm).join(', ') + '). It should have one.');
    if (pm.length > 1) out.push(where + ' has ' + pm.length + ' afternoon Studio Experiments (' + pm.map(nm).join(', ') + '). It should have one.');
    if (!am.length) out.push(where + ' has no morning Studio Experiment (only ' + pm.map(nm).join(', ') + ').');
    if (!pm.length) out.push(where + ' has no afternoon Studio Experiment (only ' + am.map(nm).join(', ') + ').');
    if (am.length === 1 && pm.length === 1 && am[0] !== pm[0] && am[0].cap !== pm[0].cap)
      out.push(where + ': the morning one (' + nm(am[0]) + ') has ' + am[0].cap + ' seats and the afternoon one (' + nm(pm[0]) + ') has ' + pm[0].cap + '. They should match.');
  });
  return out;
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
  pairUp(list);
  /* a live residency that now runs in different slots: the admins hear about it once (a stray number
     in Morning seats or Afternoon seats quietly adds a group) */
  var moved = list.filter(function (e) { var o = old.list[e.n - 1]; return e.live && o && o.live && o.slot && o.slot !== e.slot; })
    .map(function (e) { return { n: e.n, name: e.name, from: old.list[e.n - 1].slot, to: e.slot, cap: e.cap, cap2: e.cap2 }; });
  var c = { at: Date.now(), list: list, photos: photos, moved: moved };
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
