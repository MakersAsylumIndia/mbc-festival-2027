/* Meta Pixel (ad measurement) for makebreakcreate.xyz. Loaded by analytics.js, after its checks,
   so it follows the same rules: live site only, never on pages opened with a private link code.
   The pixel ID isn't a secret. It belongs to the Maker's Asylum ad account. */
(function () {
  var PIXEL_ID = '974610273084078';
  if (window.fbq) return;
  /* saved form drafts have a code in the address too (?draft=): Meta gets full addresses, so skip those visits */
  if (/[?&]draft=/i.test(location.search) || /[?&]draft=/i.test(document.referrer)) return;
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
  document,'script','https://connect.facebook.net/en_US/fbevents.js');
  fbq.disablePushState = true;   /* only count real page loads, not address changes within a page */
  fbq('set', 'autoConfig', false, PIXEL_ID);   /* no automatic button or form tracking */
  fbq('init', PIXEL_ID);
  fbq('track', 'PageView');
  /* tickets.html calls this once a payment is confirmed. Only the amount is sent. */
  window.mbcPurchase = function (rupees) {
    try { fbq('track', 'Purchase', { value: rupees, currency: 'INR' }); } catch (e) {}
  };
})();
