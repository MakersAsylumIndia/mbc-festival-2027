/* Writes the public programme (site/programme.js) into site/programme.html as plain HTML, so
   search engines and AI tools that don't run JavaScript can read the whole week. The page still
   redraws it in the browser (with TODAY / NOW / NEXT during the festival).
   Run after changing programme.js:   npm run bake  (this file: netlify/tools/bake-programme.mjs)
   npm test fails if the page is out of date (netlify/test/programme.test.mjs). */
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

var SITE = fileURLToPath(new URL('../../site/', import.meta.url));
export function baked() {
  var ctx = { URLSearchParams: URLSearchParams };
  ctx.window = ctx; vm.createContext(ctx);
  ['kit.js', 'programme.js'].forEach(function (f) { vm.runInContext(fs.readFileSync(SITE + f, 'utf8'), ctx, { filename: f }); });
  var p = ctx.MBC_PROGRAMME.publicPage(''), html = fs.readFileSync(SITE + 'programme.html', 'utf8');
  [['strip', p.strip], ['flow', p.flow], ['days', p.all]].forEach(function (x) {
    var re = new RegExp('<!--bake:' + x[0] + '-->[\\s\\S]*?<!--/bake:' + x[0] + '-->');
    if (!re.test(html)) throw new Error('programme.html has no bake:' + x[0] + ' marker');
    html = html.replace(re, function () { return '<!--bake:' + x[0] + '-->' + x[1] + '<!--/bake:' + x[0] + '-->'; });
  });
  return html;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  fs.writeFileSync(SITE + 'programme.html', baked());
  console.log('programme.html: the week is written into the page');
}
