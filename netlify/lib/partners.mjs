/* The partner logos at the bottom of the home page, copied from the Airtable table "Live Partners".
   The team adds a row (Name, Logo (Light mode), Logo (Dark mode), Link, Category) and ticks
   "Show on website". A row can be linked to its Partner enquiry: then an empty Name or Link is
   filled in from the enquiry's Organisation and Website. With only one logo, it's used in both modes.

   This file copies the ticked rows into Netlify Blobs (config/partners); functions/partners.mjs
   serves them. Refreshed by reconcile.mjs every 10 minutes, and by partners.mjs when someone opens
   the home page and the copy is more than 3 minutes old. Only ticked rows with a name and a logo
   reach the website, and only these things: name, link, category, the two logos. Logos are served
   by residency-photo.mjs, the same way as residency photos (PNG, JPG, WebP, GIF or AVIF; not SVG). */
import { configured, partnerRows } from './airtable.mjs';
import { getJSON, setJSON, takeLock, dropLock } from './store.mjs';
import { photoUrl, links } from './catalog.mjs';

var KEY = 'config/partners';
var SVG = /svg/i;

/* read Airtable now and save the copy. Throws if Airtable can't be read (the old copy stays). */
export async function refreshPartners() {
  var photos = {};
  function logo(list) {
    var a = list.filter(function (x) { return !SVG.test(x.type || ''); })[0];
    if (!a) return null;
    photos[a.id] = { url: a.url, large: a.large, type: a.type, size: a.size };
    return photoUrl(a.id);
  }
  var list = (await partnerRows()).filter(function (r) { return r.show && r.name; }).map(function (r, i) {
    var light = logo(r.light), dark = logo(r.dark);
    return { name: r.name.slice(0, 100), link: links(r.link)[0] || '', category: r.category.slice(0, 40),
      light: light || dark || '', dark: dark || light || '', order: r.order, i: i };
  }).filter(function (p) { return p.light; }).sort(function (a, b) {
    var oa = a.order == null ? 1e9 : a.order, ob = b.order == null ? 1e9 : b.order;
    return oa - ob || a.i - b.i;
  }).map(function (p) { delete p.order; delete p.i; return p; });
  /* only the logos of rows that made it onto the list are served */
  var used = {};
  list.forEach(function (p) { [p.light, p.dark].forEach(function (u) { var id = u.split('/').pop(); if (photos[id]) used[id] = photos[id]; }); });
  var c = { at: Date.now(), list: list, photos: used };
  await setJSON(KEY, c);
  return c;
}

/* the saved copy, refreshed first if it's older than maxAge (one refresh at a time) */
export async function partners(maxAge) {
  var c = await getJSON(KEY);
  if (configured() && (!c || Date.now() - c.at > maxAge)) {
    var lock = await takeLock('lock/partners', 30e3, 50);
    if (lock) {
      try { c = await refreshPartners(); }
      catch (e) { console.error('Live Partners refresh failed: ' + e.message); }
      finally { await dropLock(lock); }
    }
  }
  return c;
}
