/* Google Analytics (visitor statistics) for makebreakcreate.xyz.
   Every public page loads this file. The team pages (team.html, orders.html) don't.

   What it sends: the page address WITHOUT anything after "?" or "#", so the claim codes and
   order references in some links never reach Google. No advertising features, no Google signals.
   It only runs on the real site, so local previews and test copies don't count as visits.

   GA_ID is the Measurement ID of the "makebreakcreate.xyz" web stream in Google Analytics
   (Admin > Data streams). It isn't a secret: it is visible in every page anyway. */
(function () {
  var GA_ID = 'G-559P1449SP';
  var SITE = 'makebreakcreate.xyz';
  var host = location.hostname.replace(/^www\./, '');
  if (!GA_ID || host !== SITE) return;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', GA_ID, {
    page_location: location.origin + location.pathname,
    page_referrer: document.referrer ? document.referrer.split(/[?#]/)[0] : '',
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });

  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(s);
})();
