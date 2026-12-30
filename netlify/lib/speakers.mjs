/* The speakers on the website, copied from the Airtable table "Live speakers".
   The team adds a speaker there (often linked to a row in "Speaker applications", whose bio,
   photo, links and topic fill anything left empty) and switches Status to Live. This file
   copies the table into Netlify Blobs (config/speakers); speakers.mjs serves it to the pages.

   Refreshed by reconcile.mjs every 10 minutes, and by speakers.mjs when someone opens a page
   and the copy is more than 15 minutes old. Only Live rows reach the website: never a draft,
   and never anything from the application except bio, photo, links and topic.
   Photos are served by residency-photo.mjs, the same way as residency photos. */
import { configured, liveSpeakerRows } from './airtable.mjs';
import { getJSON, setJSON, takeLock, dropLock } from './store.mjs';
import { photoUrl, links } from './catalog.mjs';

var KEY = 'config/speakers';
var DAYS = ['Mon 18 Jan', 'Tue 19 Jan', 'Wed 20 Jan', 'Thu 21 Jan', 'Fri 22 Jan', 'Sat 23 Jan', 'Sun 24 Jan'];

function entry(r, photos) {
  var face = r.photo[0];
  if (face) photos[face.id] = { url: face.url, large: face.large, type: face.type, size: face.size };
  return { n: r.n, name: r.name, role: r.role, org: r.org || '', title: r.title, talk: r.talk, bio: r.bio, links: links(r.links),
    photo: face ? photoUrl(face.id) : '', day: DAYS.indexOf(r.day) >= 0 ? r.day : '', time: r.time.slice(0, 20), order: r.order };
}

/* read Airtable now and save the copy. Throws if Airtable can't be read (the old copy stays). */
export async function refreshSpeakers() {
  var rows = (await liveSpeakerRows()).filter(function (r) { return r.status === 'Live' && r.name; });
  var photos = {};
  var list = rows.map(function (r) { return entry(r, photos); }).sort(function (a, b) {
    var oa = a.order == null ? 1e9 : a.order, ob = b.order == null ? 1e9 : b.order;
    return oa - ob || a.n - b.n;
  });
  var c = { at: Date.now(), list: list, photos: photos };
  await setJSON(KEY, c);
  return c;
}

/* the saved copy, refreshed first if it's older than maxAge (one refresh at a time) */
export async function speakers(maxAge) {
  var c = await getJSON(KEY);
  if (configured() && (!c || Date.now() - c.at > maxAge)) {
    var lock = await takeLock('lock/speakers', 30e3, 50);
    if (lock) {
      try { c = await refreshSpeakers(); }
      catch (e) { console.error('Live speakers refresh failed: ' + e.message); }
      finally { await dropLock(lock); }
    }
  }
  return c;
}
