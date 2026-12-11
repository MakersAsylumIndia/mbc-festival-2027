/* The "I'm not a robot" tick on the forms (Google reCAPTCHA v2, checkbox).
   The page sends the tick as body.captcha; this asks Google whether it is real, once (a tick
   can't be used twice). The secret key lives only in the Netlify environment variable
   RECAPTCHA_SECRET. Until that is set, the check is skipped (and says so in the log), so the
   forms keep working; once it is set, an entry without a real tick is turned away.
   The site key (public) is RECAPTCHA_SITE_KEY at the top of site/form-kit.js. */

const VERIFY = 'https://www.google.com/recaptcha/api/siteverify';
/* the tick must have been made on the festival site (or its Netlify address), not somewhere else */
const HOSTS = /(^|\.)makebreakcreate\.xyz$|\.netlify\.app$/;

export function captchaOn() { return !!process.env.RECAPTCHA_SECRET; }

/* → { ok: true } | { ok: false, status, message } */
export async function checkCaptcha(token) {
  if (!captchaOn()) { console.warn('RECAPTCHA_SECRET is not set: the robot check is off'); return { ok: true, skipped: true }; }
  token = typeof token === 'string' ? token.trim() : '';
  if (!token || token.length > 4000) return { ok: false, status: 400, message: 'Tick "I\'m not a robot" just above the Send button, then press Send again.' };
  var r;
  try {
    var res = await fetch(VERIFY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: process.env.RECAPTCHA_SECRET, response: token }).toString(),
      signal: AbortSignal.timeout(8000)
    });
    r = await res.json();
  } catch (e) {
    console.error('reCAPTCHA check failed: ' + e.message);
    return { ok: false, status: 503, message: 'We couldn\'t check the "I\'m not a robot" tick just now. Wait a minute, tick it again and press Send; nothing you typed is lost.' };
  }
  if (r && r.success === true && HOSTS.test(String(r.hostname || ''))) return { ok: true };
  if (r && Array.isArray(r['error-codes']) && r['error-codes'].some(function (c) { return /secret/.test(c); })) console.error('reCAPTCHA: the secret key is wrong (' + r['error-codes'].join(', ') + ')');
  return { ok: false, status: 400, message: 'The "I\'m not a robot" tick didn\'t go through or has expired. Tick it again, then press Send.' };
}
