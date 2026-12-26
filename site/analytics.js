/* Google Analytics (visitor statistics) for makebreakcreate.xyz.
   Every public page loads this file. The team pages (team.html, orders.html) don't.

   Some links carry a private code: My pass (?c=), stall payment (?ref=&t=), the payment
   confirmation (?ref=) and "change your answers" form links (?edit=). Google always reports
   the first page view with the full address, whatever the settings say (tested on the live
   site, Dec 2026), so on those visits (and the next page opened from one) this file does nothing at all: no code ever reaches Google.
   Everything else is counted, with the address cut at "?". No advertising features, no Google signals.
   It only runs on the real site, so local previews and test copies don't count as visits.

   GA_ID is the Measurement ID of the "makebreakcreate.xyz" web stream in Google Analytics
   (Admin > Data streams). It isn't a secret: it is visible in every page anyway. */
(function () {
  var GA_ID = 'G-559P1449SP';
  var SITE = 'makebreakcreate.xyz';
  var PRIVATE = /[?&](c|t|ref|edit|next)=/i;   /* link codes: never track these visits */
  var host = location.hostname.replace(/^www\./, '');
  /* also skip a visit that came from such a link: Google would get the code as the previous page */
  if (!GA_ID || host !== SITE || PRIVATE.test(location.search) || PRIVATE.test(document.referrer.split('#')[0])) return;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('set', { page_location: location.origin + location.pathname, page_referrer: document.referrer ? document.referrer.split(/[?#]/)[0] : '' });
  gtag('config', GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });

  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(s);

  var m = document.createElement('script');
  m.async = true;
  m.src = 'metapixel.js';
  document.head.appendChild(m);
})();
