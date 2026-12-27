/* Sending: email (now) and WhatsApp (once its keys are in Netlify).

   EMAIL goes out over SMTP. Netlify environment variables:
     SMTP_HOST   e.g. smtp.gmail.com (Google Workspace) or smtp-relay.brevo.com
     SMTP_PORT   465 (or 587)
     SMTP_USER   the mailbox, e.g. info@makersasylum.com
     SMTP_PASS   an app password for that mailbox (never the normal password)
     MAIL_FROM   optional, e.g. "Make Break Create 2027 <info@makersasylum.com>"

   WHATSAPP uses Meta's WhatsApp Cloud API. Netlify environment variables:
     WHATSAPP_TOKEN      a permanent System User access token
     WHATSAPP_PHONE_ID   the Phone number ID (not the phone number)
     WA_TPL_CODE         approved Authentication template for login codes (default mbc_login_code)
     WA_TPL_PASS         approved Utility template with an image header and one body
                         variable, the holder's name (default mbc_pass)
     WA_LANG             template language code (default en)
   Without them, WhatsApp is simply skipped. Messages only go to people who opted in. */
import QRCode from 'qrcode';
import { qrText, siteUrl } from './passes.mjs';
import { TICKETS, oneStudio, slotsToPick } from './core.mjs';

export function mailReady() { return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS); }
export function whatsappReady() { return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID); }

var transport = null;
async function sendMail(msg) {
  if (globalThis.__MBC_MAIL) return globalThis.__MBC_MAIL(msg);   /* used by the local tests */
  if (!mailReady()) throw new Error('Email is not set up (SMTP_* in Netlify).');
  if (!transport) {
    var nm = (await import('nodemailer')).default, port = +(process.env.SMTP_PORT || 465);
    transport = nm.createTransport({ host: process.env.SMTP_HOST, port: port, secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
  }
  return transport.sendMail(Object.assign({ from: process.env.MAIL_FROM || 'Make Break Create 2027 <' + process.env.SMTP_USER + '>' }, msg));
}

/* one of the resident's two Studio Experiments (residencies): locked in by them, or changed by the
   team. exp: 'Morning: <name>' or 'Afternoon: <name>'. pass: to say what's still to pick. */
export async function sendResidencyEmail(to, name, exp, byTeam, pass) {
  var line = oneStudio(pass) ? (byTeam ? 'The MBC team has updated your Studio Experiment (residency).' : 'Your Studio Experiment (residency) is locked in.') + ' The other half of each day is yours.'
    : byTeam ? 'The MBC team has updated one of your Studio Experiments (residencies).' : 'One of your Studio Experiments (residencies) is locked in.';
  if (pass && slotsToPick(pass).length) line += ' Your ' + (!pass.experiment ? 'morning' : 'afternoon') + ' one is still to pick: do it on My pass.';
  return sendMail({ to: to, subject: (byTeam ? 'Your residency was updated' : 'Your residency is locked in') + ' · Make Break Create 2027',
    text: 'Hi ' + name + ',\n\n' + line + '\n\nStudio Experiment: ' + exp + '\n\nYou can see it on My pass: ' + siteUrl() + '/pass.html\n\nQuestions? Reply to this email.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('Your residency', '<p>Hi ' + esc(name) + ',</p><p>' + esc(line) + '</p><p><b>Studio Experiment:</b> ' + esc(exp) + '</p><p><a href="' + siteUrl() + '/pass.html">Open My pass</a></p><p>Questions? Reply to this email.</p>') });
}
/* a host's free residency (hostpick.mjs) is locked in, or the team changed it */
export async function sendHostPickEmail(to, name, exp, byTeam) {
  var line = byTeam ? 'The MBC team has set your free residency: the Studio Experiment you attend in the half of the day you don\'t host.' : 'Your free residency is locked in: the Studio Experiment you attend in the half of the day you don\'t host.';
  return sendMail({ to: to, subject: (byTeam ? 'Your free residency was updated' : 'Your free residency is locked in') + ' · Make Break Create 2027',
    text: 'Hi ' + name + ',\n\n' + line + '\n\n' + exp + '\n\nYou can see it on My pass: ' + siteUrl() + '/pass.html\n\nTo change it, reply to this email.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('Your free residency', '<p>Hi ' + esc(name) + ',</p><p>' + esc(line) + '</p><p><b>' + esc(exp) + '</b></p><p><a href="' + siteUrl() + '/pass.html">Open My pass</a></p><p>To change it, reply to this email.</p>') });
}
function hostOffer() { var d = String(TICKETS.residency.pickBy).split('-'); return 'As a host, you can also attend one other Studio Experiment for free, in the half of the day you don\'t host. Seats are limited. Pick yours on My pass by ' + (+d[2]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+d[1] - 1] + '.'; }
/* hosts who already have their pass: told once about the free residency */
export async function sendHostInvite(to, p) {
  return sendMail({ to: to, subject: 'Pick your free residency · Make Break Create 2027',
    text: 'Hi ' + p.name + ',\n\n' + hostOffer() + ' ' + siteUrl() + '/pass.html\nLog in with this email address. It\'s optional, and once you lock one in, only the team can change it.\n\nQuestions? Reply to this email.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('Pick your free residency', '<p>Hi ' + esc(p.name) + ',</p><p>' + esc(hostOffer()) + '</p><p>Log in with this email address. It\'s optional, and once you lock one in, only the team can change it.</p><p><a href="' + siteUrl() + '/pass.html" style="display:inline-block;padding:12px 20px;background:#FFD400;color:#1C1C1C;font-weight:700;text-decoration:none;border:2px solid #1C1C1C">Pick my residency</a></p><p>Questions? Reply to this email.</p>') });
}
/* a reminder to pick a residency before the deadline */
export async function sendPickReminder(to, name, by, grace, one) {
  var line = one ? (grace ? 'The deadline to pick your Studio Experiment (residency) has passed, but you still have until ' + by + ' to pick it on My pass: one, in the mornings or the afternoons.'
      : 'You haven\'t picked your Studio Experiment (residency) yet: one, in the mornings or the afternoons. Pick it on My pass by ' + by + '.')
    : grace ? 'The deadline to pick your Studio Experiments (residencies) has passed, but you still have until ' + by + ' to pick them on My pass: one for the mornings, one for the afternoons.'
    : 'You haven\'t picked both your Studio Experiments (residencies) yet: one for the mornings, one for the afternoons. Pick them on My pass by ' + by + '.';
  return sendMail({ to: to, subject: (grace ? 'Last chance: pick your ' : 'Pick your ') + (one ? 'residency' : 'residencies') + ' by ' + by + ' · Make Break Create 2027',
    text: 'Hi ' + name + ',\n\n' + line + ' ' + siteUrl() + '/pass.html\nAfter ' + (grace ? 'that' : 'the deadline') + ', the team will choose for you.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame(one ? 'Pick your residency' : 'Pick your residencies', '<p>Hi ' + esc(name) + ',</p><p>' + esc(line) + ' After ' + (grace ? 'that' : 'the deadline') + ', the team will choose for you.</p><p><a href="' + siteUrl() + '/pass.html" style="display:inline-block;padding:12px 20px;background:#FFD400;color:#1C1C1C;font-weight:700;text-decoration:none;border:2px solid #1C1C1C">Pick my ' + (one ? 'residency' : 'residencies') + '</a></p>') });
}

/* a note to the admins (Netlify env MBC_ADMIN): orders that need a check, cancellations,
   anything stuck. Plain text, no QR codes or personal data beyond names and references. */
/* a pass nobody has claimed yet: the personal claim link as a button */
export async function sendClaimReminder(to, name, link, starts, days) {
  var when = days + ' day' + (days === 1 ? '' : 's');
  return sendMail({ to: to, subject: 'Claim your pass: ' + when + ' to go · Make Break Create 2027',
    text: 'Hi ' + name + ',\n\nMake Break Create starts for you on ' + starts + ', ' + when + ' from now, and your pass isn\'t claimed yet. Claim it to get your QR code: ' + link + '\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('Claim your pass', '<p>Hi ' + esc(name) + ',</p><p>Make Break Create starts for you on <b>' + esc(starts) + '</b>, ' + esc(when) + ' from now, and your pass isn\'t claimed yet. Claim it to get the QR code you\'ll show at the venue.</p>' +
      '<p><a href="' + esc(link) + '" style="display:inline-block;padding:12px 20px;background:#FFD400;color:#1C1C1C;font-weight:700;text-decoration:none;border:2px solid #1C1C1C">Claim my pass</a></p><p>Questions? Reply to this email.</p>') });
}
export function admins() { return String(process.env.MBC_ADMIN || '').toLowerCase().split(/[\s,;]+/).filter(Boolean); }
export async function sendAlert(subject, text) {
  var to = admins(); if (!to.length) return false;
  await sendMail({ to: to.join(', '), subject: subject, text: text + '\n\n(Sent by the MBC 2027 website.)' });
  return true;
}

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function frame(title, inner) {
  return '<!doctype html><html><body style="margin:0;background:#F3F3EE;font-family:Arial,Helvetica,sans-serif;color:#0D0D12">' +
    '<div style="max-width:520px;margin:0 auto;padding:28px 18px">' +
    '<div style="display:inline-block;background:#1A1A20;color:#F2F2EC;font-weight:800;padding:6px 10px;letter-spacing:.02em">MAKE BREAK CREATE 2027</div>' +
    '<div style="background:#fff;border:2px solid #1A1A20;margin-top:14px;padding:24px">' +
    '<h1 style="font-size:22px;margin:0 0 12px">' + esc(title) + '</h1>' + inner + '</div>' +
    '<p style="font-size:12px;color:#50505C;margin-top:16px">Make Break Create 2027 · a Maker\'s Asylum festival · Moira, Goa · 18–24 Jan 2027</p>' +
    '</div></body></html>';
}

/* Maker Market: the stall is approved, here's the link to pay; and, once paid, the receipt */
function inr(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
export async function sendStallPayEmail(to, name, s, fee, link) {
  var line = 'Good news: your stall "' + s.stallName + '" is approved for the Make Break Create 2027 Maker Market (' + s.days + ').';
  var pay = 'The stall fee is ' + inr(fee) + '. Pay it on our website with this link; your stall goes on The Festival page as soon as it’s paid:';
  return sendMail({ to: to, subject: 'Your Maker Market stall is approved: pay the stall fee · Make Break Create 2027',
    text: 'Hi ' + name + ',\n\n' + line + '\n\n' + pay + '\n' + link + '\n\nYour reference is ' + s.ref + '.\n\nQuestions? Reply to this email.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('Your stall is approved', '<p>Hi ' + esc(name) + ',</p><p>' + esc(line) + '</p><p>' + esc(pay) + '</p>' +
      '<p><a href="' + esc(link) + '" style="display:inline-block;padding:12px 20px;background:#FFD400;color:#1C1C1C;font-weight:700;text-decoration:none;border:2px solid #1C1C1C">Pay ' + esc(inr(fee)) + '</a></p>' +
      '<p style="font-size:13px;color:#50505C">Your reference is <b>' + esc(s.ref) + '</b>. Questions? Reply to this email.</p>') });
}
export async function sendStallPaidEmail(to, name, s, amount, payId) {
  var line = 'Thanks: we have your stall fee of ' + inr(amount) + ' for "' + s.stallName + '" (' + s.days + '). Your stall is now on The Festival page. Your free Festival pass (and your helper\'s, if you named one) comes in a separate email within the next half hour.';
  return sendMail({ to: to, subject: 'Stall fee received · Make Break Create 2027 Maker Market',
    text: 'Hi ' + name + ',\n\n' + line + ' ' + siteUrl() + '/festival.html\n\nReference ' + s.ref + ', payment ID ' + payId + '.\n\nThe team will be in touch about setting up. Questions? Reply to this email.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('Stall fee received', '<p>Hi ' + esc(name) + ',</p><p>' + esc(line) + '</p><p><a href="' + siteUrl() + '/festival.html">See The Festival page</a></p>' +
      '<p style="font-size:13px;color:#50505C">Reference <b>' + esc(s.ref) + '</b>, payment ID ' + esc(payId) + '. The team will be in touch about setting up. Questions? Reply to this email.</p>') });
}

/* a stall the team made free (Approved-Free): it's listed, nothing to pay */
export async function sendStallFreeEmail(to, name, s) {
  var line = 'Good news: your Maker Market stall "' + s.stallName + '" (' + s.days + ') is approved, and it\'s free: there\'s no stall fee to pay. Your stall is now on The Festival page. Your free Festival pass (and your helper\'s, if you named one) comes in a separate email within the next half hour.';
  return sendMail({ to: to, subject: 'Your Maker Market stall is approved · Make Break Create 2027',
    text: 'Hi ' + name + ',\n\n' + line + ' ' + siteUrl() + '/festival.html\n\nReference ' + s.ref + '.\n\nThe team will be in touch about setting up. Questions? Reply to this email.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('Your stall is approved', '<p>Hi ' + esc(name) + ',</p><p>' + esc(line) + '</p><p><a href="' + siteUrl() + '/festival.html">See The Festival page</a></p>' +
      '<p style="font-size:13px;color:#50505C">Reference <b>' + esc(s.ref) + '</b>. The team will be in touch about setting up. Questions? Reply to this email.</p>') });
}

export async function sendCodeEmail(to, code) {
  return sendMail({ to: to, subject: code + ' is your MBC 2027 login code',
    text: 'Your Make Break Create 2027 login code is ' + code + '. It works for 10 minutes.\n\nIf you didn\'t ask for it, ignore this email.',
    html: frame('Your login code', '<p style="font-size:15px;line-height:1.5">Enter this code on the website. It works for 10 minutes.</p>' +
      '<p style="font-size:34px;font-weight:800;letter-spacing:.3em;margin:18px 0;background:#FFD60A;display:inline-block;padding:10px 14px;border:2px solid #0D0D12">' + code + '</p>' +
      '<p style="font-size:13px;color:#50505C">If you didn\'t ask for it, ignore this email. Nobody from MBC will ever ask you for this code.</p>') });
}

/* the thank-you email for every form (site/forms-config.js: email.subject / thanks / next) */
export async function sendFormEmail(to, name, e, values, ref, closes) {
  var fill = function (s) { return String(s || '').replace(/\{(\w+)\}/g, function (m, k) { return values[k] == null ? '' : String(values[k]); }); };
  var thanks = fill(e.thanks), next = fill(e.next), link = siteUrl() + '/pass.html#forms';
  /* closes: the form's last day (YYYY-MM-DD), until which the answers can be changed */
  var change = 'To see your answers or change them' + (closes ? ' (until ' + closes + ')' : '') + ', log in on My pass with this email: ';
  return sendMail({ to: to, subject: e.subject + ' · Make Break Create 2027',
    text: 'Hi ' + name + ',\n\n' + thanks + ' Your reference is ' + ref + '.\n\n' + next + '\n\n' + change + link + '\n\nQuestions? Reply to this email.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame(e.subject, '<p>Hi ' + esc(name) + ',</p><p>' + esc(thanks) + ' Your reference is <b>' + esc(ref) + '</b>.</p><p>' + esc(next) + '</p><p>' + esc(change) + '<a href="' + link + '">' + esc(link) + '</a></p><p>Questions? Reply to this email.</p>') });
}

/* to a co-host named on a Studio Experiment proposal: they can log in with this email and fill in
   their own card (links, a few lines, photo) or change the proposal, until the form closes */
export async function sendCoHostEmail(to, name, host, title, ref, closes) {
  var link = siteUrl() + '/pass.html#forms', first = String(name || '').split(' ')[0] || 'there';
  var lines = [host + ' has named you as a co-host on a Studio Experiment proposal for Make Break Create 2027' + (title ? ': "' + title + '"' : '') + ' (reference ' + ref + ').',
    'Log in on My pass with this email to add your links, a few lines about you and your photo for the website, and to see or change the proposal' + (closes ? ', until ' + closes : '') + ' or until we accept it.',
    'Not expecting this? Reply and tell us, and we\'ll take your name off.'];
  return sendMail({ to: to, subject: 'You\'re a co-host on a Studio Experiment proposal · Make Break Create 2027',
    text: 'Hi ' + first + ',\n\n' + lines[0] + '\n\n' + lines[1] + '\n' + link + '\n\n' + lines[2] + '\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('You\'re a co-host', '<p>Hi ' + esc(first) + ',</p><p>' + esc(lines[0]) + '</p><p>' + esc(lines[1]) + '</p><p><a href="' + link + '">' + esc(link) + '</a></p><p>' + esc(lines[2]) + '</p>') });
}

/* one email per person with their QR code(s): their own pass, plus any children they look after */
export async function sendPassEmail(to, passes) {
  var att = [], blocks = '';
  for (var i = 0; i < passes.length; i++) {
    var p = passes[i], cid = 'qr' + i + '@mbc';
    att.push({ filename: p.id + '.png', content: await QRCode.toBuffer(qrText(p.id), { width: 480, margin: 2, errorCorrectionLevel: 'M' }), cid: cid });
    blocks += '<div style="border:2px solid #1A1A20;padding:16px;margin:16px 0;text-align:center">' +
      '<p style="margin:0 0 4px;font-weight:800;font-size:17px">' + esc(p.name) + '</p>' +
      '<p style="margin:0 0 10px;font-size:13px;color:#50505C">' + esc(label(p)) + '</p>' +
      '<img src="cid:' + cid + '" width="240" height="240" alt="QR code for pass ' + esc(p.id) + '" style="display:block;margin:0 auto">' +
      '<p style="margin:8px 0 0;font:700 13px monospace;letter-spacing:.1em">' + esc(p.id) + '</p></div>';
  }
  return sendMail({ to: to, subject: 'Your MBC 2027 pass' + (passes.length > 1 ? 'es' : '') + ' (QR code)',
    text: 'Your QR code is attached and always on ' + siteUrl() + '/pass.html. Show it at activities and The Festival. Pass ID: ' + passes.map(function (p) { return p.id; }).join(', '),
    attachments: att,
    html: frame('Your pass', '<p style="font-size:15px;line-height:1.5">Show this QR code to the MBC team at activities and The Festival. It\'s also always on <a href="' + siteUrl() + '/pass.html">your My pass page</a>. Passes are personal and can\'t be transferred.</p>' + blocks) });
}
export async function sendChangeEmail(to, what) {
  return sendMail({ to: to, subject: 'Your MBC 2027 ticket details changed',
    text: what + '\n\nIf this wasn\'t expected, reply to this email.',
    html: frame('Ticket details changed', '<p style="font-size:15px;line-height:1.5">' + esc(what) + '</p><p style="font-size:13px;color:#50505C">If this wasn\'t expected, reply to this email.</p>') });
}
/* role passes (hosts, speakers, volunteers, award nominees): the team gives these, free; none includes meals */
/* pick: also tell a host they can pick a free residency */
export async function sendRolePassEmail(to, p, more, pick) {
  var qr = await QRCode.toBuffer(qrText(p.id), { width: 480, margin: 2, errorCorrectionLevel: 'M' });
  var roles = (p.roles || []).join(' + '), first = String(p.name || '').split(' ')[0];
  var intro = more ? 'Your pass now also covers your role as ' + roles.split(' + ').filter(function (r) { return more.indexOf(r) >= 0; }).join(' + ') + '.'
    : 'You\'re at Make Break Create 2027 as ' + roles + '. Here is your pass: it\'s free. Meals aren\'t included: everyone buys their own food, also at the community breakfasts and lunches, where we name a spot and meet.';
  if (pick) intro += ' ' + hostOffer();
  var days = niceDays(p.days || []);
  return sendMail({ to: to, subject: (more ? 'Your MBC 2027 pass is updated' : 'Your MBC 2027 pass: ' + roles) + ' (QR code)',
    attachments: [{ filename: p.id + '.png', content: qr, cid: 'qr0@mbc' }],
    text: 'Hi ' + first + ',\n\n' + intro + '\n\nRole: ' + roles + '\nDays: ' + days + '\nMeals: not included (you buy your own)' + (p.stay ? '\nFounder bed: included (show this pass at bed check-in)' : '') + '\nPass ID: ' + p.id +
      '\n\nShow the QR code (attached) to the MBC team at activities and The Festival. It\'s also always on ' + siteUrl() + '/pass.html (log in with this email). The pass is personal and can\'t be transferred.\n\nQuestions? Reply to this email.\n\nThe Make Break Create team, Maker\'s Asylum',
    html: frame('Your pass', '<p>Hi ' + esc(first) + ',</p><p style="font-size:15px;line-height:1.5">' + esc(intro) + '</p>' +
      '<div style="border:2px solid #1A1A20;padding:16px;margin:16px 0;text-align:center">' +
      '<p style="margin:0 0 4px;font-weight:800;font-size:17px">' + esc(p.name) + '</p>' +
      '<p style="margin:0 0 4px;font-size:13px;color:#50505C">' + esc(roles) + '</p>' +
      '<p style="margin:0 0 10px;font-size:13px;color:#50505C">' + esc(days) + (p.stay ? ' · founder bed' : '') + '</p>' +
      '<img src="cid:qr0@mbc" width="240" height="240" alt="QR code for pass ' + esc(p.id) + '" style="display:block;margin:0 auto">' +
      '<p style="margin:8px 0 0;font:700 13px monospace;letter-spacing:.1em">' + esc(p.id) + '</p></div>' +
      '<p style="font-size:15px;line-height:1.5">Show it to the MBC team at activities and The Festival. It\'s also always on <a href="' + siteUrl() + '/pass.html">your My pass page</a> (log in with this email). The pass is personal and can\'t be transferred.</p><p>Questions? Reply to this email.</p>') });
}
/* ['2027-01-20', '2027-01-23', '2027-01-24'] → 'Wed 20, Sat 23, Sun 24 Jan'; a run of days → 'Mon 18 to Sun 24 Jan' */
export function niceDays(days) {
  days = (days || []).slice().sort();
  if (!days.length) return '';
  var W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function d(s) { var p = s.split('-').map(Number); return W[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()] + ' ' + p[2]; }
  var mon = M[+days[days.length - 1].slice(5, 7) - 1];
  var run = days.every(function (x, i) { return !i || Date.parse(x) - Date.parse(days[i - 1]) === 864e5; });
  if (run && days.length > 2) return d(days[0]) + ' to ' + d(days[days.length - 1]) + ' ' + mon;
  return days.map(d).join(days.length === 2 && run ? ' + ' : ', ') + ' ' + mon;
}
export function label(p) {
  if (p.kind === 'role') return (p.roles || []).join(' + ') + ' · ' + niceDays(p.days) + (p.meal ? ' · meal pass' : '') + (p.stay ? ' · founder bed' : '');
  if (p.kind === 'child') return 'Child · free' + (p.meal ? ' · meal pass' : '');
  if (p.kind === 'day') return 'Festival day pass · ' + ({ sat: 'Saturday 23 Jan', sun: 'Sunday 24 Jan', both: 'Saturday + Sunday' }[p.day] || p.day);
  return 'Resident pass' + (oneStudio(p) ? ' · one Studio Experiment' : '') + (p.experiment ? ' · Mornings: ' + p.experiment : '') + (p.experiment2 ? ' · Afternoons: ' + p.experiment2 : '') + (p.meal ? ' · meal pass' : '');
}

/* ---------- WhatsApp (Meta Cloud API) ---------- */
function waNumber(phone) { var d = String(phone || '').replace(/\D/g, ''); if (d.length === 10) d = '91' + d; return d.length >= 11 ? d : ''; }
async function wa(to, template, components) {
  if (globalThis.__MBC_WA) return globalThis.__MBC_WA(to, template, components);
  var r = await fetch('https://graph.facebook.com/v21.0/' + process.env.WHATSAPP_PHONE_ID + '/messages', {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.WHATSAPP_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: to, type: 'template',
      template: { name: template, language: { code: process.env.WA_LANG || 'en' }, components: components } })
  });
  if (!r.ok) throw new Error('WhatsApp ' + r.status + ': ' + (await r.text()).slice(0, 200));
}
export async function sendCodeWhatsApp(phone, code) {
  var to = waNumber(phone); if (!to || !whatsappReady()) return false;
  /* Meta's Authentication templates take the code in the body and in the copy-code button */
  await wa(to, process.env.WA_TPL_CODE || 'mbc_login_code', [
    { type: 'body', parameters: [{ type: 'text', text: code }] },
    { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }]);
  return true;
}
export async function sendPassWhatsApp(phone, pass, imageUrl) {
  var to = waNumber(phone); if (!to || !whatsappReady()) return false;
  await wa(to, process.env.WA_TPL_PASS || 'mbc_pass', [
    { type: 'header', parameters: [{ type: 'image', image: { link: imageUrl } }] },
    { type: 'body', parameters: [{ type: 'text', text: pass.name }] }]);
  return true;
}
