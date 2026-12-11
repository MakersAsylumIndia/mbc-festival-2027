/* Shrinks a photo in the browser before it's uploaded, and turns it into WebP (JPEG where the
   browser can't make WebP). Used by the Apply page (apply.html) and Host a studio (host.html).
   MBC_SHRINK(file, edge) → Promise<Blob>: the longest side is at most `edge` pixels, 82%
   quality; anything still over 3.5 MB is shrunk again. Rejects with a message people can read. */
(function () {
  var MAXIN = 40 * 1024 * 1024, MAXOUT = 3.5 * 1024 * 1024;
  function viaImg(file) {
    return new Promise(function (ok, no) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { URL.revokeObjectURL(u); no(new Error('decode')); }; im.src = u; });
  }
  function decode(file) {
    if (window.createImageBitmap) return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return viaImg(file); });
    return viaImg(file);
  }
  function toBlob(c, type, q) { return new Promise(function (ok) { c.toBlob(ok, type, q); }); }
  window.MBC_SHRINK = function (file, edge) {
    if (!/^image\//.test(file.type) && !/\.(heic|heif|jpe?g|png|webp|gif|avif|bmp|tiff?)$/i.test(file.name)) return Promise.reject(new Error('This file type isn’t accepted. Use a photo in JPG, PNG, WebP or HEIC.'));
    if (file.size > MAXIN) return Promise.reject(new Error('Over 40 MB. Pick a smaller photo.'));
    return decode(file).then(function (img) {
      var w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
      function go(max, q) {
        var k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        return toBlob(c, 'image/webp', q).then(function (b) { return b && b.type === 'image/webp' ? b : toBlob(c, 'image/jpeg', q); })
          .then(function (b) { if (!b) throw new Error('We couldn’t process that photo.'); return b.size > MAXOUT && max > 900 ? go(Math.round(max * 0.75), 0.75) : b; });
      }
      return go(edge, 0.82);
    }, function () { throw new Error('This photo’s format can’t be opened here. Save or export it as a JPG or PNG, then add it again.'); });
  };
})();
