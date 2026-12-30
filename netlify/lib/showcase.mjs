/* Two more lists on the website, copied from Airtable the same way as the speakers
   (speakers.mjs): saved in Netlify Blobs, refreshed by reconcile.mjs every 10 minutes and by
   the page's function when the copy is more than 15 minutes old.
   - Maker Awards nominees (awards.html): rows in "Award nominations" the team ticked
     "Show on website". Never the nominator's name, email or phone. Any email address or phone
     number typed into the answers (the form asks for how to reach the makers) is removed.
   - The Festival line-up (festival.html): Live rows in "Festival line-up", stalls and headline
     artists. Never the contact email or phone.
   Photos are served by residency-photo.mjs. */
import { configured, shownNominationRows, lineupRows } from './airtable.mjs';
import { getJSON, setJSON, takeLock, dropLock } from './store.mjs';
import { photoUrl, links } from './catalog.mjs';
import FORMS from '../../site/forms-config.js';

/* a copy that refreshes itself: get(maxAge) gives the saved copy (refreshed first if older) */
function copy(key, build) {
  async function refresh() { var c = await build(); c.at = Date.now(); await setJSON(key, c); return c; }
  async function get(maxAge) {
    var c = await getJSON(key);
    if (configured() && (!c || Date.now() - c.at > maxAge)) {
      var lock = await takeLock('lock/' + key, 30e3, 50);
      if (lock) {
        try { c = await refresh(); }
        catch (e) { console.error(key + ' refresh failed: ' + e.message); }
        finally { await dropLock(lock); }
      }
    }
    return c;
  }
  return { refresh: refresh, get: get };
}

/* contact details someone may have typed into a free-text answer */
var EMAILS = /[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}/g, PHONES = /(?:\+?\d[\d\s().-]{7,}\d)/g;
export function scrub(t) {
  return String(t || '').replace(EMAILS, '').replace(PHONES, function (m) { return m.replace(/\D/g, '').length >= 10 ? '' : m; }).replace(/[ \t]*\([ \t]*\)/g, '')
    .replace(/[ \t]*[(,;:·|-][ \t]*(?=\n|$)/g, '').replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
}
function photoList(list, photos, max) {
  return list.slice(0, max).map(function (p) { photos[p.id] = { url: p.url, large: p.large, type: p.type, size: p.size }; return photoUrl(p.id); });
}
function https(u) { var l = links(u); return l[0] || ''; }

var CATS = FORMS.awards.map(function (a) { return a.name; });
var nomineesCopy = copy('config/nominees', async function () {
  var photos = {};
  var list = (await shownNominationRows()).filter(function (r) { return r.name; }).map(function (r) {
    return { id: r.rec.replace(/^rec/, '').toLowerCase(), name: scrub(r.name), category: CATS.indexOf(r.category) >= 0 ? r.category : '',
      makers: scrub(r.makers).split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 8).join('\n'),
      desc: scrub(r.desc), problem: scrub(r.problem), impact: scrub(r.impact), stage: r.stage, open: r.open,
      source: /^(Yes|Partly)$/.test(r.open) ? https(r.source) : '', link: https(r.link), photos: photoList(r.photos, photos, 8), at: r.at };
  }).sort(function (a, b) { return CATS.indexOf(a.category) - CATS.indexOf(b.category) || String(a.at).localeCompare(String(b.at)); });
  list.forEach(function (x) { delete x.at; });
  return { list: list, photos: photos };
});
export var refreshNominees = nomineesCopy.refresh, nominees = nomineesCopy.get;

/* a first picture whose file name says "logo" (the stall form names them logo-1-…): the page shows it whole instead of filling the frame */
var LOGO = /(^|[^a-z])logo([^a-z]|$)/i;
var DAYS = ['Sat 23 Jan', 'Sun 24 Jan', 'Both days'];
var lineupCopy = copy('config/lineup', async function () {
  var photos = {};
  var list = (await lineupRows()).filter(function (r) { return r.status === 'Live' && r.name && /^(Stall|Headliner)$/.test(r.type); }).map(function (r) {
    return { n: r.n, type: r.type === 'Headliner' ? 'act' : 'stall', name: r.name, category: r.type === 'Stall' ? r.category : '', genre: r.genre.slice(0, 80),
      day: DAYS.indexOf(r.day) >= 0 ? r.day : '', time: r.time.slice(0, 20), tagline: r.tagline.slice(0, 140), about: r.about, links: links(r.links),
      photo: photoList(r.photo, photos, 1)[0] || '', logo: r.type === 'Stall' && !!r.photo[0] && LOGO.test(r.photo[0].name), order: r.order };
  }).sort(function (a, b) {
    var oa = a.order == null ? 1e9 : a.order, ob = b.order == null ? 1e9 : b.order;
    return oa - ob || a.n - b.n;
  });
  list.forEach(function (x) { delete x.order; });
  return { list: list, photos: photos };
});
export var refreshLineup = lineupCopy.refresh, lineup = lineupCopy.get;
