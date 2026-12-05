/* The simple forms: Maker Awards nominations, speakers, volunteers and partners.
   Each form is described once here. The page (form-kit.js) draws it from this description,
   and the server (netlify/functions/submit-form.mjs) checks the answers with the same rules,
   so the two can't disagree. Answers go to Airtable (tables listed in netlify/lib/airtable.mjs,
   FORM_TABLES); nothing from these forms is shown on the website.

   Changing a question's wording here is safe. Adding a question also needs a column in its
   Airtable table and a line in FORM_TABLES. A choice ('choice' or 'checks') must be spelled
   exactly as the option in Airtable.

   Field types: text, textarea, email, phone, number, money (whole rupees), url (one link),
   links (1 to 6 links), choice (pick one), checks (pick any), photos.
   req: must be answered (when shown). min / max: characters for text, the value for numbers.
   show: { k: <other field>, in: [answers] } shows the field only after one of those answers;
   a hidden field's answer is dropped. closes: last day (India time), or null for always open. */
(function (root) {
  var FORMS = {
    nominate: {
      ref: 'NOM', closes: null, rate: 'submit-form',
      page: { title: 'Nominate a maker', kick: '// MAKER AWARDS · SUN 24 JAN · MOIRA, GOA', send: 'SEND THE NOMINATION',
        intro: ['For independent makers who build things that matter. Nominate your own project or someone else’s.',
          'Every nomination is read by the team. Nominees are invited to the festival, and a jury picks the winners, announced on Sunday 24 January.'] },
      sections: [
        { h: 'About you', sub: 'Who is sending the nomination. We’ll only contact you about it.', fields: [
          { k: 'by', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name' },
          { k: 'email', t: 'email', label: 'Email', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', req: true, auto: 'tel' },
          { k: 'own', t: 'choice', label: 'Is it your own project?', req: true, opts: ['Yes, it\'s mine', 'No, someone else\'s'], full: true, err: 'Tell us whether it’s your own project.' }
        ] },
        { h: 'The project', sub: 'What it is and why it matters.', fields: [
          { k: 'name', t: 'text', label: 'Name of the project', req: true, max: 120, full: true, err: 'Add the name of the project.' },
          { k: 'makers', t: 'textarea', label: 'Maker or makers', hint: 'Names, one per line. Add how to reach them if you know (email, phone, Instagram).', req: true, min: 2, max: 1500, rows: 3, full: true, err: 'Add the maker or makers.' },
          { k: 'desc', t: 'textarea', label: 'Description', hint: 'What it is, how it works, what it’s made of.', req: true, min: 40, max: 4000, rows: 5, full: true, count: true, err: 'Describe the project (a few sentences at least).' },
          { k: 'problem', t: 'textarea', label: 'What problem does it solve?', hint: 'And for whom.', req: true, min: 20, max: 2000, rows: 4, full: true, err: 'Tell us what problem it solves.' },
          { k: 'open', t: 'choice', label: 'Is it open source?', req: true, opts: ['Yes', 'Partly', 'No'], full: true, err: 'Tell us whether it’s open source.' },
          { k: 'source', t: 'url', label: 'GitHub or source link', hint: 'Where the designs, code or files are.', req: true, show: { k: 'open', in: ['Yes', 'Partly'] }, full: true, ph: 'https://github.com/…', err: 'Add the GitHub or source link.' },
          { k: 'link', t: 'url', label: 'Website or video', hint: 'Anything else that shows the project.', full: true, ph: 'https://' },
          { k: 'stage', t: 'choice', label: 'What stage is it in?', req: true, opts: ['Idea', 'Prototype', 'Testing with users', 'Deployed and in use', 'Selling or scaling up'], full: true, err: 'Tell us what stage the project is in.' },
          { k: 'impact', t: 'textarea', label: 'Impact so far', hint: 'Any numbers you have: people using it, units made, litres saved, money earned…', show: { k: 'stage', in: ['Deployed and in use', 'Selling or scaling up'] }, max: 1500, rows: 3, full: true },
          { k: 'photos', t: 'photos', kind: 'project', label: 'Photos of the project', hint: 'The project itself, in use, being made.', req: true, min: 1, max: 8, edge: 2000 }
        ] }
      ],
      email: { subject: 'We got your Maker Awards nomination', thanks: 'Thanks for nominating {name} for the Maker Awards at Make Break Create 2027.', next: 'The team reads every nomination and will get in touch if we need more. Nominees are invited to the festival; the jury picks the winners on 24 January.' },
      greet: 'by'
    },

    speak: {
      ref: 'SPK', closes: null, rate: 'submit-form',
      page: { title: 'Speak at Make Break Create', kick: '// TALKS · BREAKFAST TALKS + THE FESTIVAL · MOIRA, GOA', send: 'SEND MY TALK',
        intro: ['Breakfast talks every morning for residents, and talks at The Festival on 23–24 January.',
          'Tell us what you’d like to talk about. The team reads every proposal and talks it through with you before anything goes on the website.'] },
      sections: [
        { h: 'About you', sub: 'If your talk is accepted, your name, photo and these lines go on the website with it.', fields: [
          { k: 'name', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name', err: 'Add your name.' },
          { k: 'email', t: 'email', label: 'Email', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', hint: 'We’ll call or WhatsApp you about your talk.', req: true, auto: 'tel' },
          { k: 'links', t: 'links', label: 'Links', hint: 'LinkedIn, Instagram, your website, or any link that shows your work. At least one.', req: true, full: true },
          { k: 'bio', t: 'textarea', label: 'A few lines about you', hint: 'What you make, what you work on, where.', req: true, min: 20, max: 800, rows: 3, full: true, err: 'Write a few lines about yourself.' },
          { k: 'photo', t: 'photos', kind: 'speaker', label: 'Your photo', hint: 'A clear photo of you, for the website.', req: true, min: 1, max: 1, edge: 1200, err: 'Add a photo of yourself.' }
        ] },
        { h: 'Your talk', sub: 'What you want to say, and why here.', fields: [
          { k: 'topic', t: 'text', label: 'What do you want to talk about?', hint: 'A working title is fine.', req: true, min: 3, max: 150, full: true, err: 'Tell us the topic of your talk.' },
          { k: 'fit', t: 'textarea', label: 'Why is this topic relevant to Make Break Create?', req: true, min: 30, max: 2000, rows: 4, full: true, err: 'Tell us why the topic fits the festival.' },
          { k: 'why', t: 'textarea', label: 'Why is it important for people to hear about it?', req: true, min: 30, max: 2000, rows: 4, full: true, err: 'Tell us why people should hear it.' }
        ] }
      ],
      email: { subject: 'We got your talk proposal', thanks: 'Thanks for proposing a talk for Make Break Create 2027: "{topic}".', next: 'The team reads every proposal and will get back to you. Nothing goes on the website until we’ve talked it through with you.' },
      greet: 'name'
    },

    volunteer: {
      ref: 'VOL', closes: null, rate: 'submit-form',
      page: { title: 'Volunteer', kick: '// VOLUNTEER · 18–24 JAN 2027 · MOIRA, GOA', send: 'SIGN ME UP',
        intro: ['Help us run seven days of making: setting up studios, welcoming people, running the market and the talks, and everything in between.',
          'Tell us a little about yourself and we’ll get in touch.'] },
      sections: [
        { h: 'About you', fields: [
          { k: 'name', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name', err: 'Add your name.' },
          { k: 'email', t: 'email', label: 'Email', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', req: true, auto: 'tel' },
          { k: 'age', t: 'number', label: 'Age', req: true, min: 13, max: 100, err: 'Add your age (13 or over).' },
          { k: 'does', t: 'choice', label: 'What do you do?', req: true, opts: ['Student', 'Working with an organisation', 'Freelance or own business', 'Something else'], full: true, err: 'Tell us what you do.' },
          { k: 'school', t: 'text', label: 'Where are you studying?', hint: 'School, college or university, and what you study.', req: true, max: 150, full: true, show: { k: 'does', in: ['Student'] }, err: 'Tell us where you’re studying.' },
          { k: 'org', t: 'text', label: 'Where do you work?', hint: 'The organisation, and your role.', req: true, max: 150, full: true, show: { k: 'does', in: ['Working with an organisation'] }, err: 'Tell us where you work.' },
          { k: 'other', t: 'text', label: 'Tell us what you do', req: true, max: 150, full: true, show: { k: 'does', in: ['Freelance or own business', 'Something else'] }, err: 'Tell us what you do.' }
        ] },
        { h: 'Why volunteer', fields: [
          { k: 'why', t: 'textarea', label: 'Why do you want to volunteer at Make Break Create?', req: true, min: 20, max: 2000, rows: 4, full: true, err: 'Tell us why you’d like to volunteer.' },
          { k: 'interest', t: 'textarea', label: 'What’s your area of interest?', hint: 'What you’d most like to work on with us: electronics, woodwork, design, photography, hosting people, logistics, food…', req: true, min: 10, max: 2000, rows: 4, full: true, err: 'Tell us your area of interest.' }
        ] }
      ],
      email: { subject: 'Thanks for signing up to volunteer', thanks: 'Thanks for offering to volunteer at Make Break Create 2027.', next: 'The team will get in touch closer to the festival with what’s needed and when.' },
      greet: 'name'
    },

    partner: {
      ref: 'PAR', closes: null, rate: 'submit-form',
      page: { title: 'Partner with us', kick: '// PARTNERS + SPONSORS · MAKE BREAK CREATE 2027', send: 'SEND',
        intro: ['Sponsor or fund Make Break Create: seven days of making in Moira, Goa, run by Maker’s Asylum.',
          'Tell us about your organisation and what you have in mind. We’ll get in touch to talk it through.'] },
      sections: [
        { h: 'Your contact details', fields: [
          { k: 'contact', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name', err: 'Add your name.' },
          { k: 'role', t: 'text', label: 'Your role', hint: 'Your title or position.', max: 80 },
          { k: 'email', t: 'email', label: 'Email', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', req: true, auto: 'tel' }
        ] },
        { h: 'Your organisation', fields: [
          { k: 'org', t: 'text', label: 'Organisation', req: true, max: 150, full: true, err: 'Add the name of your organisation.' },
          { k: 'site', t: 'url', label: 'Website', full: true, ph: 'https://' },
          { k: 'about', t: 'textarea', label: 'About the organisation', hint: 'What it does, and where.', req: true, min: 20, max: 2000, rows: 4, full: true, err: 'Tell us about your organisation.' },
          { k: 'links', t: 'links', label: 'Links about you', hint: 'Anything else we should look at: social media, past sponsorships, reports.', full: true }
        ] },
        { h: 'Funding', fields: [
          { k: 'amount', t: 'money', label: 'How much would you like to fund?', hint: 'In rupees. Your best estimate is fine; we’ll work out the details together.', req: true, max: 100000000, err: 'How much you’d like to fund: a whole number of rupees.' },
          { k: 'why', t: 'textarea', label: 'Why do you want to fund Make Break Create?', req: true, min: 20, max: 2000, rows: 4, full: true, err: 'Tell us why you’d like to fund the festival.' }
        ] }
      ],
      email: { subject: 'Thanks for your interest in partnering', thanks: 'Thanks for your interest in partnering with Make Break Create 2027, on behalf of {org}.', next: 'The team will get in touch to talk it through.' },
      greet: 'contact'
    }
  };

  var EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
  var URL1 = /^https:\/\/[^\s.\/]+\.[^\s]+$/i;
  function all(f) { var out = []; f.sections.forEach(function (s) { out = out.concat(s.fields); }); return out; }
  function trim(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); }
  function label(x) { return x.label.replace(/\?$/, ''); }

  /* Check one form's answers. body: { <k>: value, ..., photos: { <kind>: count } }
     Returns { errors: [..], data: { <k>: cleaned value }, photos: { <kind>: count }, bad: [k of each field that failed] }.
     Used by the page before sending and by the server again. */
  function check(key, body) {
    var f = FORMS[key], e = [], d = {}, ph = {}, bad = [];
    function fail(x, msg) { e.push(msg); if (bad.indexOf(x.k) < 0) bad.push(x.k); }
    if (!f) return { errors: ['Unknown form.'], data: d, photos: ph };
    body = body || {};
    var fields = all(f);
    function shown(x) { return !x.show || x.show.in.indexOf(d[x.show.k]) >= 0; }
    fields.forEach(function (x) {
      var v = body[x.k], err = x.err;
      if (x.t === 'photos') {
        var n = +((body.photos || {})[x.kind]) || 0;
        var pmin = x.min || 1, pmax = x.max || 10;
        if ((x.req || n) && n < pmin) fail(x, err || (pmax === 1 ? 'Add ' + label(x).toLowerCase() + '.' : label(x) + ': add at least ' + pmin + '.'));
        else if (n > pmax) fail(x, label(x) + ': ' + pmax + ' at most.');
        ph[x.kind] = n; return;
      }
      if (!shown(x)) { d[x.k] = x.t === 'links' || x.t === 'checks' ? [] : x.t === 'number' || x.t === 'money' ? null : ''; return; }
      if (x.t === 'text' || x.t === 'textarea') {
        v = trim(v, x.max || (x.t === 'textarea' ? 2000 : 200)); d[x.k] = v;
        if ((x.req && v.length < (x.min || 2)) || (!x.req && v && v.length < (x.min || 0))) fail(x, err || 'Add ' + label(x).toLowerCase() + '.');
      } else if (x.t === 'email') {
        v = trim(v, 120).toLowerCase(); d[x.k] = v;
        if ((x.req || v) && !EMAIL.test(v)) fail(x, err || 'Add a valid email.');
      } else if (x.t === 'phone') {
        v = trim(v, 24); d[x.k] = v; var digits = v.replace(/\D/g, '').length;
        if ((x.req || v) && (digits < 8 || digits > 15)) fail(x, err || 'Add a phone number.');
      } else if (x.t === 'number' || x.t === 'money') {
        var raw = String(v == null ? '' : v).replace(x.t === 'money' ? /[,\s₹]/g : /\s/g, ''), num = raw === '' ? NaN : Number(raw);
        var okNum = isFinite(num) && Math.floor(num) === num && num >= (x.min || 0) && num <= (x.max || 1e9);
        d[x.k] = okNum ? num : null;
        if ((x.req || raw !== '') && !okNum) fail(x, err || label(x) + ': a whole number.');
      } else if (x.t === 'url') {
        v = trim(v, 500); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v.replace(/^\/+/, ''); v = v.replace(/^http:\/\//i, 'https://'); d[x.k] = v;
        if ((x.req && !v) || (v && !URL1.test(v))) fail(x, v ? label(x) + ': a full web address, starting with https://' : (err || 'Add ' + label(x).toLowerCase() + '.'));
      } else if (x.t === 'links') {
        var list = (Array.isArray(v) ? v : []).map(function (l) { l = trim(l, 300); if (l && !/^https?:\/\//i.test(l)) l = 'https://' + l.replace(/^\/+/, ''); return l.replace(/^http:\/\//i, 'https://'); }).filter(Boolean).slice(0, 6);
        d[x.k] = list;
        if (x.req && !list.length) fail(x, err || 'Add at least one link.');
        if (list.some(function (l) { return !URL1.test(l); })) fail(x, 'Each link should be a full web address, starting with https://');
      } else if (x.t === 'choice') {
        d[x.k] = x.opts.indexOf(v) >= 0 ? v : '';
        if (x.req && !d[x.k]) fail(x, err || 'Choose an answer for: ' + label(x) + '.');
      } else if (x.t === 'checks') {
        d[x.k] = (Array.isArray(v) ? v : []).filter(function (o, i, a) { return x.opts.indexOf(o) >= 0 && a.indexOf(o) === i; });
        if (x.req && !d[x.k].length) fail(x, err || 'Tick at least one: ' + label(x) + '.');
      }
    });
    if (body.consent !== true) e.push('Tick the box to say we may contact you.');
    return { errors: e, data: d, photos: ph, bad: bad };
  }

  var api = { forms: FORMS, check: check, fields: all };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MBC_FORMS = api;
})(this);
