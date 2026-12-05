/* Every form on the site except tickets: Studio Experiment proposals, Host a studio, Maker
   Awards nominations, speakers, volunteers and partners.
   Each form is described once here. The page (form-kit.js) draws it from this description,
   and the server (netlify/functions/submit-form.mjs) checks the answers with the same rules,
   so the two can't disagree. Answers go to Airtable (tables listed in netlify/lib/airtable.mjs,
   FORM_TABLES). Only Maker Awards nominations the team ticks "Show on website" appear on the
   website (awards.html), never with the nominator's name or contact details.
   Whoever sent a form can log in with its email (My pass) to see it and change it until the
   form closes.

   Changing a question's wording here is safe. Adding a question also needs a column in its
   Airtable table and a line in FORM_TABLES (npm test fails if one is missing). A choice
   ('choice' or 'checks') must be spelled exactly as the option in Airtable, unless
   FORM_TABLES translates it (values).

   Field types: text, textarea, email, phone, number, money (whole rupees), url (one link),
   links (1 to 6 links), choice (pick one), checks (pick any), photos, place (a pin on a map
   and/or a pasted map link), info (a paragraph, no answer), budget (the worked cost example
   under the budget questions, no answer).
   req: must be answered (when shown). min / max: characters for text, the value for numbers.
   show: { k: <other field>, in: [answers] } shows the field (or, on a section, the whole
   section) only after one of those answers; a hidden field's answer is dropped.
   closes: last day (India time), or null for always open. After it, the form can't be sent
   or changed.
   consent: the wording of the tick box at the end, when it isn't the usual one.
   noun / named: how My pass lists someone's answers (e.g. "Talk proposal" and the topic).

   The space questions (SPACE below) are shared: Host a studio asks them on their own, and a
   Studio Experiment proposal asks them when the host says they have a space. Either way the
   space lands in the Airtable table Space offers. */
(function (root) {
  /* where the map opens (Moira), and the facilities tick boxes (must match Airtable's Facilities choices) */
  var MAP = { centre: [15.6093, 73.8495], zoom: 13 };
  var FACILITIES = ['Wi-Fi', 'Power backup', 'Projector or screen', 'Electronics bench', '3D printers', 'Laser cutter', 'CNC',
    'Woodworking tools', 'Metalworking tools', 'Sewing machines or looms', 'Kitchen', 'Toilets', 'Outdoor space', 'Parking', 'Step-free access'];
  /* the space questions, used by both forms below */
  function SPACE() {
    return [
      { k: 'spaceName', t: 'text', label: 'Name of the space', req: true, max: 100, full: true, ph: 'e.g. The Mango Shed', err: 'Give the space a name.' },
      { k: 'spaceDesc', t: 'textarea', label: 'Description', hint: 'What the space is, how big it is, what it’s normally used for, light, power, noise, and anything a group of makers should know.', req: true, min: 40, max: 3000, rows: 5, count: true, err: 'Describe the space (a few sentences at least).' },
      { k: 'capacity', t: 'number', label: 'How many people can it host?', hint: 'Working at the same time, comfortably.', req: true, min: 1, max: 1000, err: 'How many people it can host: a number from 1 to 1000.' },
      { k: 'place', t: 'place', label: 'Where is it?', hint: 'Tap or click the map where the space is (drag the pin to adjust it), or paste a link from Google Maps. Both is best.', req: true, err: 'Show us where the space is: drop a pin on the map or paste a map link.' },
      { k: 'address', t: 'textarea', label: 'Address or area', hint: 'So we can find it on the ground: house name, road, landmark, village.', req: true, min: 5, max: 400, rows: 2, err: 'Add the address or area of the space.' },
      { k: 'facilities', t: 'checks', label: 'The space has', hint: 'Tick all that apply.', opts: FACILITIES },
      { k: 'equipment', t: 'textarea', label: 'Equipment and tools', hint: 'Machines, hand tools, workbenches, tables and chairs, anything else you can provide. Say if something needs supervision.', req: true, min: 10, max: 3000, rows: 4, err: 'Tell us what equipment and tools the space has or can provide.' },
      { k: 'spacePhotos', t: 'photos', kind: 'space', label: 'Photos of the space', hint: 'Inside, outside, the work areas and the equipment.', req: true, min: 2, max: 10, edge: 2000 }
    ];
  }
  /* The Maker Awards categories: the nomination form asks for one, and the Maker Awards page
     filters by them. Placeholder wording until the awards are announced. The names must match
     the Category choices in the Airtable table Award nominations. */
  var AWARDS = [
    { name: 'Community Impact', short: 'Community', about: 'Projects that make life better for a neighbourhood, a village or a group of people, and that the people themselves helped shape.' },
    { name: 'Open Source & Open Hardware', short: 'Open source', about: 'Designs, code and files shared openly so anyone can build, fix or improve on them.' },
    { name: 'Sustainability & Repair', short: 'Repair', about: 'Things that waste less: repaired, reused, remade, or designed to last and be fixed.' },
    { name: 'Young Maker (under 25)', short: 'Young maker', about: 'Made by someone under 25 (or a team of them): school, college or self-taught.' },
    { name: 'Craft & Material Innovation', short: 'Craft', about: 'New takes on traditional crafts and materials: textiles, wood, clay, metal, bamboo, and the tools to work them.' }
  ];
  var FORMS = {
    apply: {
      ref: 'APP', closes: '2026-12-24', noun: 'Studio Experiment proposal', named: 'title',
      page: { title: 'Propose a Studio Experiment', kick: '// APPLY · STUDIO EXPERIMENTS · MOIRA, GOA', send: 'SEND MY PROPOSAL', back: 'index.html#experiments',
        intro: ['Run a five-day residency at Make Break Create, 18–22 January 2027, for people who bought a Resident pass to build with you.',
          'The team reads every proposal and talks it through with you before anything goes on the website.'] },
      sections: [
        { h: 'About you', sub: 'The person hosting the residency. If it’s accepted, your name, photo and these lines go on the website with it.', fields: [
          { k: 'name', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name', err: 'Add your name.' },
          { k: 'email', t: 'email', label: 'Email', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', hint: 'We’ll call or WhatsApp you about your proposal.', req: true, auto: 'tel' },
          { k: 'links', t: 'links', label: 'Links', hint: 'LinkedIn, Instagram, your website, or any link that shows your work. At least one.', req: true, err: 'Add at least one link: LinkedIn, Instagram, a website or anything that shows your work.' },
          { k: 'bio', t: 'textarea', label: 'A few lines about you', hint: 'What you make, what you teach, where you work.', req: true, min: 20, max: 800, rows: 3, err: 'Write a few lines about yourself.' },
          { k: 'hostPhoto', t: 'photos', kind: 'host', label: 'Your photo', hint: 'A clear photo of you, for the website. Any photo format; we shrink it before sending.', req: true, min: 1, max: 1, edge: 1200, err: 'Add a photo of yourself.' }
        ] },
        { h: 'The residency', sub: 'What would people build with you over five days?', fields: [
          { k: 'title', t: 'text', label: 'Title', req: true, min: 3, max: 100, full: true, ph: 'e.g. Soft circuits on handloom', err: 'Give your residency a title.' },
          { k: 'about', t: 'textarea', label: 'What is it about?', hint: 'What you’ll do together each day, the skills and tools involved, and who it’s for.', req: true, min: 40, max: 4000, rows: 6, count: true, err: 'Tell us what the residency is about (a few sentences at least).' },
          { k: 'ranBefore', t: 'choice', label: 'Have you run this before?', req: true, opts: ['Yes', 'No, it’s new'], err: 'Tell us whether you’ve run it before.' },
          { k: 'before', t: 'textarea', label: 'Where and when?', hint: 'And how it went: how many came, what they made.', max: 1500, rows: 3, show: { k: 'ranBefore', in: ['Yes'] } },
          { k: 'costInfo', t: 'info', text: '<b>Your budget, for five days.</b> If you’ve run it before, what it cost then. <b>Fixed cost</b> is what the residency costs whether 1, 5 or 10 people come: your fee, setting up, tools you bring. <b>Cost per participant</b> grows with each person: materials, kits, consumables.' },
          { k: 'fixed', t: 'money', label: 'Fixed cost', req: true, max: 10000000, err: 'Fixed cost: a whole number of rupees (0 if there is none).' },
          { k: 'perHead', t: 'money', label: 'Cost per participant', req: true, max: 1000000, err: 'Cost per participant: a whole number of rupees (0 if there is none).' },
          { k: 'seats', t: 'number', label: 'Maximum seats', hint: 'The most people you can host in one residency.', req: true, min: 1, max: 100, err: 'Maximum seats: a number from 1 to 100.' },
          { k: 'costEx', t: 'budget', fixed: 'fixed', per: 'perHead', seats: 'seats' },
          { k: 'outcome', t: 'textarea', label: 'What will participants come away with?', hint: 'What they’ll have made, learned or be able to do.', req: true, min: 20, max: 2000, rows: 4, err: 'Tell us what participants will come away with.' },
          { k: 'workPhotos', t: 'photos', kind: 'work', label: 'Photos from workshops you’ve run', hint: 'If you have them: 4 to 10 photos.', min: 4, max: 10, edge: 2000 }
        ] },
        { h: 'The space', sub: 'Every Studio Experiment happens in a studio in or near Moira. Don’t have one? That’s fine: we can match you with one.', fields: [
          { k: 'space', t: 'choice', label: 'Do you have a place where you can host it?', req: true, opts: ['Yes', 'No, I need one', 'Not sure yet'], err: 'Tell us whether you have a space to host it.' },
          { k: 'spaceNotes', t: 'textarea', label: 'What do you have in mind?', hint: 'A place you’re thinking of, or what kind of space you’d need.', max: 1500, rows: 3, show: { k: 'space', in: ['Not sure yet'] } }
        ] },
        { h: 'Your space', sub: 'The same questions we ask anyone offering a studio. It goes to the team with your proposal.', show: { k: 'space', in: ['Yes'] }, fields: SPACE() }
      ],
      email: { subject: 'We got your Studio Experiment proposal', thanks: 'Thanks for proposing "{title}" for Make Break Create 2027.', next: 'The team reads every proposal and will get back to you by email. Nothing is published until we’ve talked it through with you.' },
      greet: 'name'
    },

    host: {
      ref: 'SPC', closes: '2026-12-24', noun: 'Studio offer', named: 'spaceName',
      page: { title: 'Host a studio', kick: '// HOST A STUDIO · STUDIO EXPERIMENTS · MOIRA, GOA', send: 'OFFER THIS SPACE', back: 'index.html#experiments',
        intro: ['Have a workshop, studio, barn, courtyard or hall in or near Moira? Lend it to a Studio Experiment: a group of makers building together for five days, 18–22 January 2027.',
          'The team looks at every space, usually with a visit, and agrees everything with you before anything goes on the website.'] },
      sections: [
        { h: 'The space', sub: 'Tell us what it’s like to work there.', fields: SPACE() },
        { h: 'Contact person', sub: 'Who we should talk to about the space.', fields: [
          { k: 'contact', t: 'text', label: 'Name', req: true, max: 80, auto: 'name', err: 'Add the contact person’s name.' },
          { k: 'role', t: 'text', label: 'Role', hint: 'Owner, manager, caretaker…', max: 80 },
          { k: 'email', t: 'email', label: 'Email', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', hint: 'We’ll call or WhatsApp to arrange a visit.', req: true, auto: 'tel' }
        ] }
      ],
      email: { subject: 'We got your studio offer', thanks: 'Thanks for offering {spaceName} for Make Break Create 2027.', next: 'The team looks at every space and will get back to you by phone or email, usually with a visit. Nothing is published until we’ve agreed it with you.' },
      greet: 'contact'
    },

    nominate: {
      ref: 'NOM', closes: '2027-01-11', noun: 'Maker Awards nomination', named: 'name',
      page: { title: 'Nominate a maker', kick: '// MAKER AWARDS · SUN 24 JAN · MOIRA, GOA', send: 'SEND THE NOMINATION',
        intro: ['For independent makers who build things that matter. Nominate your own project or someone else’s, in one of five categories (see the <a href="awards.html">Maker Awards</a>).',
          'Every nomination is read by the team. Nominations the team shortlists may be shown on the Maker Awards page (the project, never your name or contact details). Nominees are invited to the festival, and a jury picks the winners, announced on Sunday 24 January.'] },
      consent: 'The Make Break Create team may contact me about this nomination, and may show the project (not my name or contact details) on the Maker Awards page.',
      sections: [
        { h: 'About you', sub: 'Who is sending the nomination. We’ll only contact you about it.', fields: [
          { k: 'by', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name' },
          { k: 'email', t: 'email', label: 'Email', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', req: true, auto: 'tel' },
          { k: 'own', t: 'choice', label: 'Is it your own project?', req: true, opts: ['Yes, it\'s mine', 'No, someone else\'s'], full: true, err: 'Tell us whether it’s your own project.' }
        ] },
        { h: 'The maker', sub: 'Who we should contact about the nomination: the lead maker. If it’s shortlisted, they’re invited to the festival.', show: { k: 'own', in: ['No, someone else\'s'] }, fields: [
          { k: 'nomName', t: 'text', label: 'Their name', req: true, max: 80, err: 'Add the maker’s name.' },
          { k: 'nomEmail', t: 'email', label: 'Their email', req: true, err: 'Add the maker’s email.' },
          { k: 'nomPhone', t: 'phone', label: 'Their phone', req: true, err: 'Add the maker’s phone number.' }
        ] },
        { h: 'The project', sub: 'What it is and why it matters.', fields: [
          { k: 'category', t: 'choice', label: 'Which award category?', hint: 'Pick the one it fits best. The team may move it to another.', req: true, opts: AWARDS.map(function (a) { return a.name; }), full: true, err: 'Choose an award category.' },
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
      ref: 'SPK', closes: '2027-01-03', noun: 'Talk proposal', named: 'topic',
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
      ref: 'VOL', closes: '2027-01-11', noun: 'Volunteer sign-up', named: '',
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
      ref: 'PAR', closes: '2027-01-24', noun: 'Partner enquiry', named: 'org',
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
  var NOANSWER = { info: 1, budget: 1 };
  /* every question of a form, in order; a section's `show` is passed on to its questions */
  function all(f) {
    var out = [];
    f.sections.forEach(function (s) {
      s.fields.forEach(function (x) {
        if (s.show && !x.show) { var y = {}; Object.keys(x).forEach(function (k) { y[k] = x[k]; }); y.show = s.show; x = y; }
        out.push(x);
      });
    });
    return out;
  }
  function trim(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); }
  function label(x) { return x.label.replace(/\?$/, ''); }
  /* somewhere in or around India (keeps out typos like a swapped latitude and longitude) */
  function inIndia(lat, lng) { return lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 97.5; }
  function r6(n) { return Math.round(n * 1e6) / 1e6; }
  /* coordinates written in a map link: …!3d15.61!4d73.85 (the place itself), …/@15.61,73.85,17z,
     ?q=15.61,73.85, ?mlat=…&mlon=… (OpenStreetMap). Short links (maps.app.goo.gl) have none. */
  function coordsFromLink(url) {
    var s = String(url || ''), m; try { s = decodeURIComponent(s); } catch (e) {}
    if ((m = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/))) return [+m[1], +m[2]];
    if ((m = s.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/))) return [+m[1], +m[2]];
    if ((m = s.match(/[?&](?:q|query|ll|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/))) return [+m[1], +m[2]];
    if ((m = s.match(/[?&]mlat=(-?\d{1,2}\.\d+)&mlon=(-?\d{1,3}\.\d+)/))) return [+m[1], +m[2]];
    return null;
  }
  function toHttps(l) { l = trim(l, 500); if (l && !/^https?:\/\//i.test(l)) l = 'https://' + l.replace(/^\/+/, ''); return l.replace(/^http:\/\//i, 'https://'); }

  /* Check one form's answers. body: { <k>: value, ..., photos: { <kind>: count } }
     A place answer is { lat, lng, link }.
     Returns { errors: [..], data: { <k>: cleaned value }, photos: { <kind>: count }, bad: [k of each field that failed] }.
     Used by the page before sending and by the server again. */
  function check(key, body) {
    var f = Object.prototype.hasOwnProperty.call(FORMS, key) ? FORMS[key] : null, e = [], d = {}, ph = {}, bad = [];
    function fail(x, msg) { e.push(msg); if (bad.indexOf(x.k) < 0) bad.push(x.k); }
    if (!f) return { errors: ['Unknown form.'], data: d, photos: ph, bad: bad };
    body = body || {};
    function shown(x) { return !x.show || x.show.in.indexOf(d[x.show.k]) >= 0; }
    all(f).forEach(function (x) {
      if (NOANSWER[x.t]) return;
      var v = body[x.k], err = x.err;
      if (x.t === 'photos') {
        var n = shown(x) ? +((body.photos || {})[x.kind]) || 0 : 0, pmin = x.min || 1, pmax = x.max || 10;
        if ((x.req && shown(x) || n) && n < pmin) fail(x, err || (pmax === 1 ? 'Add ' + label(x).toLowerCase() + '.' : label(x) + ': add at least ' + pmin + '.'));
        else if (n > pmax) fail(x, label(x) + ': ' + pmax + ' at most.');
        ph[x.kind] = n; return;
      }
      if (!shown(x)) { d[x.k] = x.t === 'links' || x.t === 'checks' ? [] : x.t === 'number' || x.t === 'money' || x.t === 'place' ? null : ''; return; }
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
        v = toHttps(v); d[x.k] = v;
        if ((x.req && !v) || (v && !URL1.test(v))) fail(x, v ? label(x) + ': a full web address, starting with https://' : (err || 'Add ' + label(x).toLowerCase() + '.'));
      } else if (x.t === 'links') {
        var list = (Array.isArray(v) ? v : []).map(function (l) { return toHttps(String(l).slice(0, 300)); }).filter(Boolean).slice(0, 6);
        d[x.k] = list;
        if (x.req && !list.length) fail(x, err || 'Add at least one link.');
        if (list.some(function (l) { return !URL1.test(l); })) fail(x, 'Each link should be a full web address, starting with https://');
      } else if (x.t === 'choice') {
        d[x.k] = x.opts.indexOf(v) >= 0 ? v : '';
        if (x.req && !d[x.k]) fail(x, err || 'Choose an answer for: ' + label(x) + '.');
      } else if (x.t === 'checks') {
        d[x.k] = (Array.isArray(v) ? v : []).filter(function (o, i, a) { return x.opts.indexOf(o) >= 0 && a.indexOf(o) === i; });
        if (x.req && !d[x.k].length) fail(x, err || 'Tick at least one: ' + label(x) + '.');
      } else if (x.t === 'place') {
        v = v && typeof v === 'object' ? v : {};
        var p = { lat: null, lng: null, link: toHttps(v.link) }, hasPin = v.lat != null && v.lat !== '' && v.lng != null && v.lng !== '';
        if (hasPin) {
          var la = +v.lat, ln = +v.lng;
          if (inIndia(la, ln)) { p.lat = r6(la); p.lng = r6(ln); } else fail(x, 'The pin on the map is outside India. Move it to the space.');
        }
        if (p.link && !URL1.test(p.link)) fail(x, 'The map link should be a full web address, starting with https://');
        if (x.req && !hasPin && !p.link) fail(x, err || 'Show us where it is on the map.');
        if (!hasPin && p.link) { var c = coordsFromLink(p.link); if (c && inIndia(c[0], c[1])) { p.lat = r6(c[0]); p.lng = r6(c[1]); } }
        d[x.k] = p;
      }
    });
    if (body.consent !== true) e.push('Tick the box to say we may contact you.');
    return { errors: e, data: d, photos: ph, bad: bad };
  }

  /* is the form still open on this day? (YYYY-MM-DD, India time) */
  function isOpen(key, today) { var f = FORMS[key]; return !!f && (!f.closes || today <= f.closes); }
  /* today's date in India, YYYY-MM-DD */
  function todayIST(now) { return new Date((now || Date.now()) + 5.5 * 3600e3).toISOString().slice(0, 10); }

  var api = { forms: FORMS, awards: AWARDS, isOpen: isOpen, todayIST: todayIST, check: check, fields: all, map: MAP, coordsFromLink: coordsFromLink, inIndia: inIndia };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MBC_FORMS = api;
})(this);
