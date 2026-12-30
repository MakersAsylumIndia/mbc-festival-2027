/* "People of the Festival" on the home page, copied from the Airtable table of that name.
   The team adds a row (Name, Photo, Title, Link, Role at the Festival) and ticks "Show on website".
   This file copies the ticked rows into Netlify Blobs (config/people); people.mjs serves them.

   A stand-in until the live Studio Experiments and speakers fill the home page: when it goes,
   delete this file, functions/people.mjs, the People section in index.html and its line in
   reconcile.mjs and residency-photo.mjs.

   Refreshed by reconcile.mjs every 10 minutes, and by people.mjs when someone opens the home
   page and the copy is more than 15 minutes old. Only ticked rows with a name reach the website,
   and only these five things: name, photo, title, link, role. Photos are served by
   residency-photo.mjs, the same way as residency photos. */
import { configured, peopleRows } from './airtable.mjs';
import { getJSON, setJSON, takeLock, dropLock } from './store.mjs';
import { photoUrl, links } from './catalog.mjs';

var KEY = 'config/people';

/* read Airtable now and save the copy. Throws if Airtable can't be read (the old copy stays). */
export async function refreshPeople() {
  var rows = (await peopleRows()).filter(function (r) { return r.show && r.name; });
  var photos = {};
  var list = rows.map(function (r, i) {
    var face = r.photo[0];
    if (face) photos[face.id] = { url: face.url, large: face.large, type: face.type, size: face.size };
    return { name: r.name.slice(0, 80), title: r.title.slice(0, 120), role: r.role.slice(0, 60), link: links(r.link)[0] || '',
      photo: face ? photoUrl(face.id) : '', order: r.order, i: i };
  }).sort(function (a, b) {
    var oa = a.order == null ? 1e9 : a.order, ob = b.order == null ? 1e9 : b.order;
    return oa - ob || a.i - b.i;
  }).map(function (p) { delete p.order; delete p.i; return p; });
  var c = { at: Date.now(), list: list, photos: photos };
  await setJSON(KEY, c);
  return c;
}

/* the saved copy, refreshed first if it's older than maxAge (one refresh at a time) */
export async function people(maxAge) {
  var c = await getJSON(KEY);
  if (configured() && (!c || Date.now() - c.at > maxAge)) {
    var lock = await takeLock('lock/people', 30e3, 50);
    if (lock) {
      try { c = await refreshPeople(); }
      catch (e) { console.error('People of the Festival refresh failed: ' + e.message); }
      finally { await dropLock(lock); }
    }
  }
  return c;
}
