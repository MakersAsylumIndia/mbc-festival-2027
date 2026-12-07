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
  /* the facilities tick boxes (must match Airtable's Facilities choices) */
  var FACILITIES = ['Wi-Fi', 'Power backup', 'Projector or screen', 'Electronics bench', '3D printers', 'Laser cutter', 'CNC',
    'Woodworking tools', 'Metalworking tools', 'Sewing machines or looms', 'Kitchen', 'Toilets', 'Outdoor space', 'Parking', 'Step-free access'];
  /* the space questions, used by both forms below */
  function SPACE() {
    return [
      { k: 'hoursInfo', t: 'info', text: '<b>The space is needed from 9 AM to 6:30 PM, Mon 18 to Fri 22 January 2027,</b> with a lunch break in between. Every studio hosts two Studio Experiments a day: one in the morning (9 AM–1 PM) and one in the afternoon (2:30–6:30 PM).' },
      { k: 'spaceName', t: 'text', label: 'Name of the space', req: true, max: 100, full: true, ph: 'e.g. The Mango Shed', err: 'Give the space a name.' },
      { k: 'spaceDesc', t: 'textarea', label: 'Description', hint: 'What the space is, how big it is, what it’s normally used for, light, power, noise, and anything a group of makers should know.', req: true, min: 40, max: 3000, rows: 5, count: true, err: 'Describe the space (a few sentences at least).' },
      { k: 'capacity', t: 'number', label: 'How many people can it host?', hint: 'Working at the same time, comfortably.', req: true, min: 1, max: 1000, err: 'How many people it can host: a number from 1 to 1000.' },
      { k: 'place', t: 'place', label: 'Where is it?', hint: 'Paste a link from Google Maps. On your phone or computer: open the place in Google Maps, press Share, then Copy link.', req: true, err: 'Paste a Google Maps link to the space.' },
      { k: 'address', t: 'textarea', label: 'Address or area', hint: 'So we can find it on the ground: house name, road, landmark, village.', req: true, min: 5, max: 400, rows: 2, err: 'Add the address or area of the space.' },
      { k: 'facilities', t: 'checks', label: 'The space has', hint: 'Tick all that apply.', opts: FACILITIES },
      { k: 'equipment', t: 'textarea', label: 'Equipment and tools', hint: 'Machines, hand tools, workbenches, tables and chairs, anything else you can provide. Say if something needs supervision.', req: true, min: 10, max: 3000, rows: 4, err: 'Tell us what equipment and tools the space has or can provide.' },
      { k: 'spacePhotos', t: 'photos', kind: 'space', label: 'Photos of the space', hint: 'Inside, outside, the work areas and the equipment.', req: true, min: 2, max: 10, edge: 2000 }
    ];
  }
  /* The Maker Awards categories: the nomination form asks for one, and the Maker Awards page
     filters by them. Placeholder wording until the awards are announced. The names must match
     the Category choices in the Airtable table Award nominations. */
  /* Maker Market stalls: the kinds (must match the Category choices in Airtable's Maker Market
     applications and Festival line-up tables, and KINDS in festival.html) and the days */
  var STALL_KINDS = ['Makers & hardware', 'Craft & textiles', 'Art & prints', 'Books & zines', 'Food & drink', 'Repair & reuse', 'Other'];
  var STALL_DAYS = ['Both days', 'Sat 23 Jan', 'Sun 24 Jan'];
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
          'It must fit in 20 hours: 4 hours a day for 5 days, either every morning (9 AM–1 PM) or every afternoon (2:30–6:30 PM). Plan it for people with beginner to intermediate skills, so someone new to the craft can keep up and someone with some experience still learns something.',
          'The team reads every proposal and talks it through with you before anything goes on the website.'] },
      sections: [
        { h: 'About you', sub: 'The lead host: the person we talk to about the residency. If it’s accepted, your name, photo and these lines go on the website with it.', fields: [
          { k: 'name', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name', err: 'Add your name.' },
          { k: 'email', t: 'email', label: 'Email', hint: 'You’ll use this to log in on My pass and see or change your answers later.', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', hint: 'We’ll call or WhatsApp you about your proposal.', req: true, auto: 'tel' },
          { k: 'links', t: 'links', label: 'Links', hint: 'LinkedIn, Instagram, your website, or any link that shows your work. At least one.', req: true, err: 'Add at least one link: LinkedIn, Instagram, a website or anything that shows your work.' },
          { k: 'bio', t: 'textarea', label: 'A few lines about you', hint: 'What you make, what you teach, where you work.', req: true, min: 20, max: 800, rows: 3, err: 'Write a few lines about yourself.' },
          { k: 'hostPhoto', t: 'photos', kind: 'host', label: 'Your photo', hint: 'A clear photo of you, for the website. Any photo format; we shrink it before sending.', req: true, min: 1, max: 1, edge: 1200, err: 'Add a photo of yourself.' },
          { k: 'coHosts', t: 'people', more: true, kind: 'cohost', label: 'Co-hosts', hint: 'Running it with someone? Add each of them: their name, email and phone are enough to send this. Their links, a few lines and a photo can wait: we email each co-host, and they can log in on My pass with their own email and fill those in, until the form closes or we accept the proposal. Leave this empty if it’s just you.', one: 'Co-host', add: 'Add a co-host', max: 4 }
        ] },
        { h: 'The residency', sub: 'What would people build with you over five days, four hours a day (20 hours in all)? Each Studio Experiment runs either every morning or every afternoon.', fields: [
          { k: 'title', t: 'text', label: 'Title', req: true, min: 3, max: 100, full: true, ph: 'e.g. Soft circuits on handloom', err: 'Give your residency a title.' },
          { k: 'about', t: 'textarea', label: 'What is it about?', hint: 'What you’ll do together each day, the skills and tools involved, and who it’s for.', req: true, min: 40, max: 4000, rows: 6, count: true, err: 'Tell us what the residency is about (a few sentences at least).' },
          { k: 'ranBefore', t: 'choice', label: 'Have you run this before?', req: true, opts: ['Yes', 'No, it’s new'], err: 'Tell us whether you’ve run it before.' },
          { k: 'before', t: 'textarea', label: 'Where and when?', hint: 'And how it went: how many came, what they made.', max: 1500, rows: 3, show: { k: 'ranBefore', in: ['Yes'] } },
          { k: 'slotPref', t: 'choice', label: 'When would you rather run it?', hint: 'Just your preference. We slot Studio Experiments by availability, so it may not be the one you pick.', req: true, opts: ['Mornings (9 AM–1 PM)', 'Afternoons (2:30–6:30 PM)', 'Either works'], err: 'Tell us whether you’d rather run it in the mornings or the afternoons (or either).' },
          { k: 'minAge', t: 'checks', label: 'Open to ages 13–17?', hint: 'Every Studio Experiment is open to adults (18+). Tick this only if it’s safe and suitable for ages 13–17 as well. Under-18s are booked by an adult on the same order, but they join your studio on their own, without an adult beside them.', opts: ['Yes, it’s safe for ages 13–17 too'] },
          { k: 'shareInfo', t: 'info', text: '<b>How hosts are paid: a revenue share.</b> Every resident joins two Studio Experiments, one in the mornings and one in the afternoons. For every Resident pass sold, the pass price less GST is shared: <b>{hostShare}% to each of the two hosts</b>, {communityShare}% to community events, and {maShare}% to Maker’s Asylum for managing and marketing the festival. <b>Your {hostShare}% covers everything your residency costs, including the venue fee and materials.</b> It’s worked out on the pass price after any discount, less GST; meal passes and founder beds aren’t shared. For example, a ₹{earlyPrice} early-bird pass is ₹{earlyNet} before GST, so your share is ₹{hostEarly} per resident in your Studio Experiment.' },
          { k: 'costInfo', t: 'info', text: '<b>Your costs, for five days.</b> These come out of your revenue share, so tell us what they are and we’ll check together that the residency works for you. <b>Fixed cost</b> is what it costs whatever the number of seats: the venue fee, setup, tools, shared materials and so on. <b>Cost per participant</b> grows with each person: materials, kits, consumables.' },
          { k: 'fixed', t: 'money', label: 'Fixed cost', req: true, max: 10000000, err: 'Fixed cost: a whole number of rupees (0 if there is none).' },
          { k: 'perHead', t: 'money', label: 'Cost per participant', req: true, max: 1000000, err: 'Cost per participant: a whole number of rupees (0 if there is none).' },
          { k: 'seats', t: 'number', label: 'Maximum seats', hint: 'The most people you can host in one residency.', req: true, min: 1, max: 100, err: 'Maximum seats: a number from 1 to 100.' },
          { k: 'costEx', t: 'budget', fixed: 'fixed', per: 'perHead', seats: 'seats' },
          { k: 'outcome', t: 'textarea', label: 'What will participants come away with?', hint: 'What they’ll have made, learned or be able to do.', req: true, min: 20, max: 2000, rows: 4, err: 'Tell us what participants will come away with.' },
          { k: 'prereqInfo', t: 'info', text: '<b>Pre-requisites.</b> What participants need before they arrive: the skills they should already have, and anything they should bring. Leave these empty if anyone can join with nothing.' },
          { k: 'skills', t: 'skills', label: 'Skills needed', hint: 'Type a skill and choose the level it’s needed at.', levels: ['Beginner', 'Intermediate'], add: 'Add a skill', max: 8 },
          { k: 'bring', t: 'items', label: 'What to bring', hint: 'Equipment participants should bring, like a laptop or a pair of pliers. Add one at a time, or several separated by commas.', ph: 'e.g. laptop, safety glasses', max: 20 },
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
        intro: ['Have a workshop, studio, barn, courtyard or hall in or near Moira? Lend it to two Studio Experiments: groups of makers building together, one every morning and one every afternoon, 18–22 January 2027. The space is needed from 9 AM to 6:30 PM each day, with a lunch break in between.',
          'The team looks at every space, usually with a visit, and agrees everything with you before anything goes on the website.'] },
      sections: [
        { h: 'The space', sub: 'Tell us what it’s like to work there.', fields: SPACE() },
        { h: 'Contact person', sub: 'Who we should talk to about the space.', fields: [
          { k: 'contact', t: 'text', label: 'Name', req: true, max: 80, auto: 'name', err: 'Add the contact person’s name.' },
          { k: 'role', t: 'text', label: 'Role', hint: 'Owner, manager, caretaker…', max: 80 },
          { k: 'email', t: 'email', label: 'Email', hint: 'You’ll use this to log in on My pass and see or change your answers later.', req: true, auto: 'email' },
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
          { k: 'email', t: 'email', label: 'Email', hint: 'You’ll use this to log in on My pass and see or change your answers later.', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', req: true, auto: 'tel' },
          { k: 'own', t: 'choice', label: 'Is it your own project?', req: true, opts: ['Yes, it\'s mine', 'No, someone else\'s'], full: true, err: 'Tell us whether it’s your own project.' }
        ] },
        { h: 'The makers', sub: 'The lead maker first: we contact them about the nomination, and if it’s shortlisted they’re invited to the festival. Then add anyone who made it with them, each with their own details.', show: { k: 'own', in: ['No, someone else\'s'] }, fields: [
          { k: 'makers', t: 'people', label: 'The makers', one: 'Maker', lead: 'lead', add: 'Add another maker', req: true, min: 1, max: 8, err: 'Add the lead maker’s name, email and phone.' }
        ] },
        { h: 'Who made it with you', sub: 'You’re already in as the first maker. Add anyone who made it with you, each with their own details. Leave this empty if it’s just you.', show: { k: 'own', in: ['Yes, it\'s mine'] }, fields: [
          { k: 'team', t: 'people', label: 'Other makers', one: 'Maker', from: 2, add: 'Add another maker', max: 7 }
        ] },
        { h: 'The project', sub: 'What it is and why it matters.', fields: [
          { k: 'category', t: 'choice', label: 'Which award category?', hint: 'Pick the one it fits best. The team may move it to another.', req: true, opts: AWARDS.map(function (a) { return a.name; }), full: true, err: 'Choose an award category.' },
          { k: 'name', t: 'text', label: 'Name of the project', req: true, max: 120, full: true, err: 'Add the name of the project.' },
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
          { k: 'email', t: 'email', label: 'Email', hint: 'You’ll use this to log in on My pass and see or change your answers later.', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', hint: 'We’ll call or WhatsApp you about your talk.', req: true, auto: 'tel' },
          { k: 'org', t: 'text', label: 'Organisation', hint: 'Optional. Where you work or what you run, if you’d like it shown with your name.', max: 100 },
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
          { k: 'email', t: 'email', label: 'Email', hint: 'You’ll use this to log in on My pass and see or change your answers later.', req: true, auto: 'email' },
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

    /* a Maker Market stall. Nothing is paid with the form: once the team sets the row to
       Approved, the website emails a pay link (stall.html); once paid, the stall is listed on
       The Festival page. The fee per day is in tickets-config.js (stall.perDay). */
    market: {
      ref: 'MKT', closes: '2027-01-11', noun: 'Maker Market stall', named: 'stallName',
      page: { title: 'Sell at the Maker Market', kick: '// MAKER MARKET · THE FESTIVAL · 23–24 JAN · MOIRA, GOA', send: 'SEND MY STALL',
        intro: ['A market of things people make, fix, print and cook, at The Festival on Saturday 23 and Sunday 24 January.',
          'Tell us about your stall. The team reads every application. Nothing is charged now: the stall fee is paid only once we approve your stall, and it goes on The Festival page once it’s paid.'] },
      consent: 'The Make Break Create team may contact me about this stall, and may show its name, logo, photos, description and links on the website once it’s paid for.',
      sections: [
        { h: 'Contact person', sub: 'Who we talk to about the stall. If it’s approved, the pay link goes to this email.', fields: [
          { k: 'name', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name', err: 'Add your name.' },
          { k: 'email', t: 'email', label: 'Email', hint: 'You’ll use this to log in on My pass and see or change your answers later.', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', hint: 'We’ll call or WhatsApp you about your stall.', req: true, auto: 'tel' }
        ] },
        { h: 'Your stall', sub: 'Once the stall is paid for, its name, logo and links go on The Festival page.', fields: [
          { k: 'stallName', t: 'text', label: 'Stall name', hint: 'Your brand, or your own name. As it should appear on the website.', req: true, max: 80, full: true, err: 'Add a name for your stall.' },
          { k: 'brand', t: 'choice', label: 'Do you have a brand or a registered business?', req: true, opts: ['Registered business', 'A brand, not registered', 'Just me'], full: true, err: 'Tell us whether you have a brand or a registered business.' },
          { k: 'legal', t: 'text', label: 'Registered business name', hint: 'As registered.', req: true, max: 120, show: { k: 'brand', in: ['Registered business'] }, err: 'Add the registered business name.' },
          { k: 'gstin', t: 'text', label: 'GSTIN', hint: 'If you have one.', min: 15, max: 15, show: { k: 'brand', in: ['Registered business'] }, err: 'A GSTIN has 15 letters and numbers.' },
          { k: 'links', t: 'links', label: 'Links', hint: 'Instagram, your website or online shop: anything that shows what you make. At least one.', req: true, full: true },
          { k: 'logo', t: 'photos', kind: 'logo', label: 'Logo', hint: 'If you have one. A square picture works best.', min: 1, max: 1, edge: 1200 }
        ] },
        { h: 'What you sell', sub: 'What people will find at your stall.', fields: [
          { k: 'category', t: 'choice', label: 'What kind of stall is it?', hint: 'Pick the closest. The team may change it.', req: true, opts: STALL_KINDS, full: true, err: 'Choose what kind of stall it is.' },
          { k: 'products', t: 'textarea', label: 'What you sell', hint: 'What you make, what it’s made of, how it’s made. This goes on the website with your stall.', req: true, min: 40, max: 2000, rows: 5, full: true, count: true, err: 'Describe what you sell (a few sentences at least).' },
          { k: 'prices', t: 'text', label: 'Price range', hint: 'Roughly, from the cheapest thing to the dearest.', max: 80, ph: '₹200 to ₹2,500' },
          { k: 'shots', t: 'photos', kind: 'products', label: 'Photos of your products', hint: 'Clear photos of the things you’ll sell.', req: true, min: 3, max: 10, edge: 2000, err: 'Add at least 3 photos of your products.' }
        ] },
        { h: 'Your days', sub: 'The Maker Market is open on both days of The Festival.', fields: [
          { k: 'days', t: 'choice', label: 'Which days do you want a stall?', req: true, opts: STALL_DAYS, full: true, err: 'Choose your days.' },
          { k: 'fee', t: 'info', text: '<b>The stall fee is ₹{perDay} a day</b> (₹{bothDays} for both days). Nothing is charged now. If we approve your stall, we email you a link to pay on this website, and your stall goes on The Festival page once it’s paid.' },
          { k: 'notes', t: 'textarea', label: 'Anything else we should know?', hint: 'Power, space or setup needs, sharing a stall, anything.', max: 1000, rows: 3, full: true }
        ] }
      ],
      email: { subject: 'We got your Maker Market stall application', thanks: 'Thanks for applying for a stall at the Make Break Create 2027 Maker Market: "{stallName}".',
        next: 'The team reads every application and will get back to you. Nothing is charged now: if your stall is approved, we email you a link to pay the stall fee, and your stall goes on The Festival page once it’s paid.' },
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
          { k: 'email', t: 'email', label: 'Email', hint: 'You’ll use this to log in on My pass and see or change your answers later.', req: true, auto: 'email' },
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
  /* a link from Google Maps: maps.app.goo.gl/…, goo.gl/maps/…, google.com/maps…, maps.google.com… (.com, .co.in, .in) */
  var MAPLINK = /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.(com|co\.in|in)\/maps|maps\.google\.(com|co\.in|in)([\/?#]|$))/i;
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
      if (!shown(x)) { d[x.k] = x.t === 'links' || x.t === 'checks' || x.t === 'people' || x.t === 'skills' || x.t === 'items' ? [] : x.t === 'number' || x.t === 'money' || x.t === 'place' ? null : ''; return; }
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
      } else if (x.t === 'people') {
        var ppl = (Array.isArray(v) ? v : []).slice(0, 30).map(function (p) {
          p = p && typeof p === 'object' ? p : {};
          var o = { name: trim(p.name, 80), email: trim(p.email, 120).toLowerCase(), phone: trim(p.phone, 24) };
          /* more: a co-host's links, a few lines and whether their photo has arrived (all optional) */
          if (x.more) { o.links = (Array.isArray(p.links) ? p.links : []).map(function (l) { return toHttps(String(l).slice(0, 300)); }).filter(Boolean).slice(0, 4); o.bio = trim(p.bio, 800); o.photo = p.photo === true; }
          return o;
        }).filter(function (p) { return p.name || p.email || p.phone; });
        d[x.k] = ppl;
        if (x.req && ppl.length < (x.min || 1)) fail(x, err || 'Add the ' + (x.one || 'person').toLowerCase() + '’s name, email and phone.');
        if (ppl.length > (x.max || 8)) fail(x, label(x) + ': ' + (x.max || 8) + ' at most.');
        if (x.kind) { var pn = +((body.photos || {})[x.kind]) || 0; ph[x.kind] = pn; if (pn > 3 * (x.max || 8)) fail(x, label(x) + ': too many photos.'); }
        ppl.forEach(function (p, i) {
          var who = (x.one || 'Person') + ' ' + (i + (x.from || 1)), dg = p.phone.replace(/\D/g, '').length;
          if (p.name.length < 2) fail(x, who + ': add their name.');
          if (!EMAIL.test(p.email)) fail(x, who + ': add a valid email.');
          if (dg < 8 || dg > 15) fail(x, who + ': add a phone number.');
          if (x.more && p.links.some(function (l) { return !URL1.test(l); })) fail(x, who + ': each link should be a full web address, starting with https://');
        });
      } else if (x.t === 'skills') {
        /* rows of { skill, level }: a typed skill and one of x.levels */
        var sk = (Array.isArray(v) ? v : []).slice(0, 30).map(function (s) {
          s = s && typeof s === 'object' ? s : {};
          return { skill: trim(s.skill, 80), level: x.levels.indexOf(s.level) >= 0 ? s.level : '' };
        }).filter(function (s) { return s.skill; });
        d[x.k] = sk;
        if (x.req && !sk.length) fail(x, err || 'Add at least one skill.');
        if (sk.length > (x.max || 8)) fail(x, label(x) + ': ' + (x.max || 8) + ' at most.');
        sk.forEach(function (s) { if (!s.level) fail(x, label(x) + ': choose a level for “' + s.skill + '”.'); });
      } else if (x.t === 'items') {
        /* a list of short things; commas split one entry into several */
        var it = [];
        (Array.isArray(v) ? v : []).slice(0, 100).forEach(function (s) { String(s == null ? '' : s).split(',').forEach(function (p) { p = trim(p, 80); if (p && it.indexOf(p) < 0) it.push(p); }); });
        d[x.k] = it;
        if (x.req && !it.length) fail(x, err || 'Add at least one: ' + label(x) + '.');
        if (it.length > (x.max || 20)) fail(x, label(x) + ': ' + (x.max || 20) + ' at most.');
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
        else if (p.link && !MAPLINK.test(p.link)) fail(x, 'The map link should be a link from Google Maps (open the place, press Share, then Copy link).');
        if (x.req && !hasPin && !p.link) fail(x, err || 'Paste a Google Maps link.');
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

  var api = { forms: FORMS, awards: AWARDS, stallKinds: STALL_KINDS, stallDays: STALL_DAYS, isOpen: isOpen, todayIST: todayIST, check: check, fields: all, coordsFromLink: coordsFromLink, inIndia: inIndia };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MBC_FORMS = api;
})(this);
