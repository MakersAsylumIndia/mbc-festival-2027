/* Counts the website's own Airtable calls, per India-time day, per job and per table, because
   Airtable only shows one running total for the month. Shown to admins on usage.html
   (team-usage.mjs). lib/airtable.mjs sends every request through airFetch() here.

   Keys:
     airuse/<day>/<job>/<copy>   { "<table>:read|write": n }: what one running copy of a function
                                 has sent. Only that copy writes the key, so two at once can't
                                 overwrite each other's count.
     airday/<day>                a finished day, added up by usage-rollup.mjs (its airuse/ keys
                                 are then deleted)

   A request is counted when it's sent, whether or not Airtable accepts it. Counting never stops
   or fails a request: if the store is down, that count is lost and the website carries on.
   Not counted: anything else that uses the base (Claude, scripts, other tools with a token). */
import { getJSON, setJSON, remove, listKeys } from './store.mjs';

export var JOBS = { reconcile: 'Every 10 min (reconcile)', 'role-passes': 'Role passes', stalls: 'Stalls', website: 'Pages, forms and orders' };
var TABLES = {
  tblf9FMuBJCEz8GBc: 'Orders', tblWU1a68c8wWp82Q: 'Residents', tblytutbQKIa8qDcb: 'Children', tblHQ4dRMJ5HI8J2Q: 'Day passes', tblUoPppFfiQMsWe5: 'Check-ins',
  tbl3tzBzNBXfmwvGW: 'Live residencies', tblpbw7fcmfxcXZCU: 'Live speakers', tblrh5hp1eIunViVL: 'People of the Festival', tbl1GO5kfBDOrdG0E: 'Coupons', tblk6ePMdebgbn70I: 'Live Partners',
  tblxCtDMU7mrKcwAq: 'Residency applications', tblG1ToKrkIqtA06a: 'Space offers', tblQGiVOpJ1EexxpN: 'Award nominations', tblIOYScBQUuapMCs: 'Speaker applications',
  tblOj5E0vJRt6Vfax: 'Maker Market applications', tblwHNfwhBTw8VwND: 'Volunteers', tblp8arQuenqcZwbl: 'Partner enquiries', tblLBGYnwVIkOScf1: 'Festival line-up',
  tblhmn2pxwDCpf51N: 'Role passes', tbl7EFZ4iq9L5gvBE: 'Feedback'
};
export function dayIST(ms) { return new Date((ms == null ? Date.now() : ms) + 5.5 * 3600e3).toISOString().slice(0, 10); }

/* ---------- counting ---------- */
var copy = Math.random().toString(36).slice(2) + Date.now().toString(36), job = 'website';
/* a scheduled function says which job it is, once, at the top of its file */
export function countAs(name) { job = name; }

var counts = {};   /* airuse/<day>/<job>/<copy> → its counts */
var changed = {}, writing = Promise.resolve(), queued = null;
async function put() {
  var ks = Object.keys(changed); changed = {};
  for (var i = 0; i < ks.length; i++) {
    try { await setJSON(ks[i], Object.assign({}, counts[ks[i]])); }
    catch (e) { changed[ks[i]] = 1; console.error('Airtable call count not saved: ' + (e && e.name)); }   /* the next call tries again */
  }
}
/* one write at a time; calls sent while one is being written share the next one */
function save() {
  if (!queued) queued = writing.then(function () { queued = null; writing = put(); return writing; });
  return queued;
}
/* a write that never answers: later calls start afresh instead of waiting behind it */
function giveUp() { queued = null; writing = Promise.resolve(); Object.keys(counts).forEach(function (k) { changed[k] = 1; }); }
function note(url, method) {
  var p = new URL(url).pathname.split('/'), key = 'airuse/' + dayIST() + '/' + job + '/' + copy;   /* /v0/<base>/<table or row>/… */
  var what = (/^tbl/.test(p[3] || '') ? p[3] : 'photos') + ':' + (!method || method === 'GET' ? 'read' : 'write');
  var c = counts[key] = counts[key] || {};
  c[what] = (c[what] || 0) + 1; changed[key] = 1;
  return save();
}
/* fetch(), counted. The count is saved while Airtable answers, so it adds next to no time; a slow
   store is given 1.5 seconds. (It has to finish here: Netlify stops a function once it has replied.) */
export async function airFetch(url, opt) {
  var timer, saved = Promise.resolve();
  try {
    saved = Promise.race([note(url, opt && opt.method), new Promise(function (ok) { timer = setTimeout(function () { giveUp(); ok(); }, 1500); })]);
  } catch (e) { console.error('Airtable call not counted: ' + (e && e.name)); }
  try { return await fetch(url, opt); }
  finally { await saved.catch(function () {}); clearTimeout(timer); }
}

/* ---------- adding up ---------- */
function blank(day) { return { day: day, total: 0, jobs: {}, tables: {} }; }
async function addUp(day, keys) {
  var d = blank(day);
  for (var i = 0; i < keys.length; i += 25) {
    var part = keys.slice(i, i + 25), vals = await Promise.all(part.map(function (k) { return getJSON(k); }));
    part.forEach(function (k, j) {
      var by = k.split('/')[2];
      Object.keys(vals[j] || {}).forEach(function (what) {
        var n = +vals[j][what] || 0, w = what.split(':'), name = w[0] === 'photos' ? 'Photo uploads' : TABLES[w[0]] || w[0];
        var t = d.tables[name] = d.tables[name] || { read: 0, write: 0 };
        d.total += n; d.jobs[by] = (d.jobs[by] || 0) + n; t[w[1]] += n;
      });
    });
  }
  return d;
}
/* the last n days, newest first; days before counting started are left out, later ones with no calls show 0 */
export async function usageDays(n) {
  var done = await listKeys('airday/'), raw = await listKeys('airuse/'), out = [];
  var first = done.map(function (k) { return k.slice(7); }).concat(raw.map(function (k) { return k.split('/')[1]; })).sort()[0];
  for (var i = 0; first && i < n; i++) {
    var day = dayIST(Date.now() - i * 864e5);
    if (day < first) break;
    out.push((done.indexOf('airday/' + day) >= 0 && await getJSON('airday/' + day)) || await addUp(day, raw.filter(function (k) { return k.indexOf('airuse/' + day + '/') === 0; })));
  }
  return out;
}
/* finished days → one key each. The total is saved before its parts are deleted, and a day that
   already has a total is never added up again, so stopping half way can't change a number. */
export async function rollUp(until) {
  var today = dayIST(), raw = (await listKeys('airuse/')).filter(function (k) { return k.split('/')[1] < today; }), out = [];
  var days = raw.map(function (k) { return k.split('/')[1]; }).filter(function (d, i, a) { return a.indexOf(d) === i; }).sort();
  for (var i = 0; i < days.length && until(); i++) {
    var mine = raw.filter(function (k) { return k.split('/')[1] === days[i]; }), d = await getJSON('airday/' + days[i]);
    if (!d) { d = await addUp(days[i], mine); await setJSON('airday/' + days[i], d); }
    out.push(d);
    for (var j = 0; j < mine.length && until(); j += 25) await Promise.all(mine.slice(j, j + 25).map(remove));
  }
  return out;
}
