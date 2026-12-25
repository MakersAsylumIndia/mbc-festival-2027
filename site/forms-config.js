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
      { k: 'spacePhotos', t: 'photos', kind: 'space', video: true, label: 'Photos of the space', hint: 'Inside, outside, the work areas and the equipment. Short video clips work too.', req: true, min: 2, max: 10, edge: 2000 }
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
      ref: 'APP', closes: '2026-12-28', noun: 'Studio Experiment proposal', named: 'title',
      page: { title: 'Propose a Studio Experiment', kick: '// APPLY · STUDIO EXPERIMENTS · MOIRA, GOA', send: 'SEND MY PROPOSAL', back: 'index.html#experiments',
        intro: ['Run a five-day residency at Make Break Create, 18–22 January 2027, for people who bought a Resident pass to build with you.',
          'It must fit in 20 hours: 4 hours a day for 5 days, every morning (9 AM–1 PM) or every afternoon (2:30–6:30 PM). You can also run it twice, with a separate group in the mornings and in the afternoons. Plan it for people with beginner to intermediate skills, so someone new to the craft can keep up and someone with some experience still learns something.',
          'The team reads every proposal and talks it through with you before anything goes on the website.'] },
      sections: [
        { h: 'About you', sub: 'The lead host: the person we talk to about the residency. If it’s accepted, your name, photo and these lines go on the website with it.', fields: [
          { k: 'name', t: 'text', label: 'Your name', req: true, max: 80, auto: 'name', err: 'Add your name.' },
          { k: 'email', t: 'email', label: 'Email', hint: 'You’ll use this to log in on My pass and see or change your answers later.', req: true, auto: 'email' },
          { k: 'phone', t: 'phone', label: 'Phone', hint: 'We’ll call or WhatsApp you about your proposal.', req: true, auto: 'tel' },
          { k: 'links', t: 'links', label: 'Links', hint: 'LinkedIn, Instagram, your website, or any link that shows your work. At least one.', req: true, err: 'Add at least one link: LinkedIn, Instagram, a website or anything that shows your work.' },
          { k: 'bio', t: 'textarea', label: 'A few lines about you', hint: 'What you make, what you teach, where you work.', req: true, min: 20, max: 800, rows: 3, err: 'Write a few lines about yourself.' },
          { k: 'hostPhoto', t: 'photos', kind: 'host', face: true, label: 'Your photo', hint: 'A clear photo of you, for the website. Any photo format. Next you fit your face in a circle, so it sits like everyone else’s.', req: true, min: 1, max: 1, edge: 1200, err: 'Add a photo of yourself.' },
          { k: 'coHosts', t: 'people', more: true, kind: 'cohost', label: 'Co-hosts', hint: 'Running it with someone? Add each of them: their name, email and phone are enough to send this. Their links, a few lines and a photo can wait: we email each co-host, and they can log in on My pass with their own email and fill those in, until the form closes or we accept the proposal. Leave this empty if it’s just you.', one: 'Co-host', add: 'Add a co-host', max: 4 }
        ] },
        { h: 'The residency', sub: 'What would people build with you over five days, four hours a day (20 hours in all)? Each Studio Experiment runs every morning or every afternoon. You can also run it twice: one group in the mornings and another in the afternoons.', fields: [
          { k: 'title', t: 'text', label: 'Title', req: true, min: 3, max: 100, full: true, ph: 'e.g. Soft circuits on handloom', err: 'Give your residency a title.' },
          { k: 'about', t: 'textarea', label: 'What is it about?', hint: 'What you’ll do together each day, the skills and tools involved, and who it’s for.', req: true, min: 40, max: 4000, rows: 6, count: true, err: 'Tell us what the residency is about (a few sentences at least).' },
          { k: 'ranBefore', t: 'choice', label: 'Have you run this before?', req: true, opts: ['Yes', 'No, it’s new'], err: 'Tell us whether you’ve run it before.' },
          { k: 'before', t: 'textarea', label: 'Where and when?', hint: 'And how it went: how many came, what they made.', max: 1500, rows: 3, show: { k: 'ranBefore', in: ['Yes'] } },
          { k: 'slotPref', t: 'choice', label: 'When would you rather run it?', hint: 'Just your preference. We slot Studio Experiments by availability, so it may not be the one you pick. Choose Both to run it twice, with a separate group each time.', req: true, opts: ['Mornings (9 AM–1 PM)', 'Afternoons (2:30–6:30 PM)', 'Either works', 'Both: run it twice, with a morning group and an afternoon group'], err: 'Tell us whether you’d rather run it in the mornings, the afternoons, either, or both.' },
          { k: 'minAge', t: 'checks', label: 'Open to ages 13–17?', hint: 'Every Studio Experiment is open to adults (18+). Tick this only if it’s safe and suitable for ages 13–17 as well. Under-18s are booked by an adult on the same order, but they join your studio on their own, without an adult beside them.', opts: ['Yes, it’s safe for ages 13–17 too'] },
          { k: 'shareInfo', t: 'info', text: '<b>How hosts are paid: a revenue share.</b> Most Resident passes are for two Studio Experiments, one in the mornings and one in the afternoons; there’s also a lower-priced pass for just one. For every two-Studio-Experiment pass sold, the pass price less GST is shared: <b>{hostShare}% to each of the two residencies</b>, {communityShare}% to community events, and {maShare}% to Maker’s Asylum for managing and marketing the festival. <b>Your residency’s {hostShare}% covers everything your residency costs, including the venue fee and materials.</b> It’s worked out on the pass price after any discount, less GST; meal passes and founder beds aren’t shared. For example, a ₹{earlyPrice} early-bird pass for two is ₹{earlyNet} before GST, so your residency’s share is ₹{hostEarly} per resident in your Studio Experiment.' },
          { k: 'minSeats', t: 'number', label: 'Minimum sign-ups', hint: 'The fewest people you need for it to happen (running it twice: both groups together). If fewer than this have signed up 3 days before it starts (by 15 January), the residency is cancelled.', req: true, min: 1, max: 100, err: 'Minimum sign-ups: a number from 1 to 100.' },
          { k: 'seats', t: 'number', label: 'Maximum seats', hint: 'The most people your residency can take in one session. Running it twice? The most in each group.', req: true, min: 1, max: 100, atLeast: 'minSeats', err: 'Maximum seats: a number from 1 to 100.' },
          { k: 'outcome', t: 'textarea', label: 'What will participants come away with?', hint: 'What they’ll have made, learned or be able to do.', req: true, min: 20, max: 2000, rows: 4, err: 'Tell us what participants will come away with.' },
          { k: 'prereqInfo', t: 'info', text: '<b>Pre-requisites.</b> What participants need before they arrive: the skills they should already have, and anything they should bring. Leave these empty if anyone can join with nothing.' },
          { k: 'skills', t: 'skills', label: 'Skills needed', hint: 'Type a skill and choose the level it’s needed at.', levels: ['Beginner', 'Intermediate'], add: 'Add a skill', max: 8 },
          { k: 'bring', t: 'items', label: 'What to bring', hint: 'Equipment participants should bring, like a laptop or a pair of pliers. Add one at a time, or several separated by commas.', ph: 'e.g. laptop, safety glasses', max: 20 },
          { k: 'workPhotos', t: 'photos', kind: 'work', video: true, label: 'Photos from workshops you’ve run', hint: 'If you have them: 2 to 10 photos or short video clips.', min: 2, max: 10, edge: 2000 },
          { k: 'videoLinks', t: 'links', video: true, label: 'Video links', hint: 'Longer videos of your workshops or your work, on YouTube or Vimeo. If the residency is accepted, they play on its page.', ph: 'https://youtube.com/watch?v=…' }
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
          { k: 'photos', t: 'photos', kind: 'project', video: true, label: 'Photos of the project', hint: 'The project itself, in use, being made. Short video clips work too.', req: true, min: 1, max: 8, edge: 2000 }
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
          { k: 'photo', t: 'photos', kind: 'speaker', face: true, label: 'Your photo', hint: 'A clear photo of you, for the website. Next you fit your face in a circle, so it sits like everyone else’s.', req: true, min: 1, max: 1, edge: 1200, err: 'Add a photo of yourself.' }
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
          { k: 'shots', t: 'photos', kind: 'products', video: true, label: 'Photos of your products', hint: 'Clear photos of the things you’ll sell. Short video clips work too.', req: true, min: 3, max: 10, edge: 2000, err: 'Add at least 3 photos of your products.' }
        ] },
        { h: 'Your days', sub: 'The Maker Market is open on both days of The Festival.', fields: [
          { k: 'days', t: 'choice', label: 'Which days do you want a stall?', req: true, opts: STALL_DAYS, full: true, err: 'Choose your days.' },
          { k: 'fee', t: 'info', text: '<b>The stall fee is ₹{perDay} a day</b> (₹{bothDays} for both days). Nothing is charged now. If we approve your stall, we email you a link to pay on this website, and your stall goes on The Festival page once it’s paid. Each stall gets <b>two free Festival passes</b> for its days: one for you and one for a helper.' },
          { k: 'notes', t: 'textarea', label: 'Anything else we should know?', hint: 'Power, space or setup needs, sharing a stall, anything.', max: 1000, rows: 3, full: true }
        ] },
        { h: 'Your helper', sub: 'Your stall comes with a second free pass, for one person helping you at it. Don’t know who yet? Skip this: you can send us their details later and we’ll add them.', fields: [
          { k: 'helper', t: 'choice', label: 'Will someone help you at the stall?', opts: ['Yes, add their details', 'Not sure yet', 'No, just me'], full: true },
          { k: 'helperName', t: 'text', label: 'Helper’s name', req: true, max: 80, show: { k: 'helper', in: ['Yes, add their details'] }, err: 'Add your helper’s name.' },
          { k: 'helperEmail', t: 'email', label: 'Helper’s email', hint: 'Their own email, not yours: their pass is sent here.', req: true, show: { k: 'helper', in: ['Yes, add their details'] }, err: 'Add your helper’s email.' },
          { k: 'helperPhone', t: 'phone', label: 'Helper’s phone', show: { k: 'helper', in: ['Yes, add their details'] } }
        ] }
      ],
      email: { subject: 'We got your Maker Market stall application', thanks: 'Thanks for applying for a stall at the Make Break Create 2027 Maker Market: "{stallName}".',
        next: 'The team reads every application and will get back to you. Nothing is charged now: if your stall is approved, we email you a link to pay the stall fee, and your stall goes on The Festival page once it’s paid. You and your helper then get free Festival passes by email.' },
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
  /* ---------- phone numbers: a country code and the number ---------- */
  /* Every country and territory, India first ([code digits, letters, name]); the same list as the
     tickets page. A number is kept as "+91 9876543210": the code, a space, the number without its
     leading 0. "Other" is for anyone whose code isn't listed: the whole number with its code. */
  var CC = [['91', 'IN', 'India']].concat('Afghanistan|AF|93;Albania|AL|355;Algeria|DZ|213;American Samoa|AS|1684;Andorra|AD|376;Angola|AO|244;Anguilla|AI|1264;Antigua and Barbuda|AG|1268;Argentina|AR|54;Armenia|AM|374;Aruba|AW|297;Australia|AU|61;Austria|AT|43;Azerbaijan|AZ|994;Bahamas|BS|1242;Bahrain|BH|973;Bangladesh|BD|880;Barbados|BB|1246;Belarus|BY|375;Belgium|BE|32;Belize|BZ|501;Benin|BJ|229;Bermuda|BM|1441;Bhutan|BT|975;Bolivia|BO|591;Bosnia and Herzegovina|BA|387;Botswana|BW|267;Brazil|BR|55;British Virgin Islands|VG|1284;Brunei|BN|673;Bulgaria|BG|359;Burkina Faso|BF|226;Burundi|BI|257;Cambodia|KH|855;Cameroon|CM|237;Canada|CA|1;Cape Verde|CV|238;Cayman Islands|KY|1345;Central African Republic|CF|236;Chad|TD|235;Chile|CL|56;China|CN|86;Colombia|CO|57;Comoros|KM|269;Congo|CG|242;Congo (DRC)|CD|243;Cook Islands|CK|682;Costa Rica|CR|506;Cote d\'Ivoire|CI|225;Croatia|HR|385;Cuba|CU|53;Curacao|CW|599;Cyprus|CY|357;Czechia|CZ|420;Denmark|DK|45;Djibouti|DJ|253;Dominica|DM|1767;Dominican Republic|DO|1809;Ecuador|EC|593;Egypt|EG|20;El Salvador|SV|503;Equatorial Guinea|GQ|240;Eritrea|ER|291;Estonia|EE|372;Eswatini|SZ|268;Ethiopia|ET|251;Falkland Islands|FK|500;Faroe Islands|FO|298;Fiji|FJ|679;Finland|FI|358;France|FR|33;French Guiana|GF|594;French Polynesia|PF|689;Gabon|GA|241;Gambia|GM|220;Georgia|GE|995;Germany|DE|49;Ghana|GH|233;Gibraltar|GI|350;Greece|GR|30;Greenland|GL|299;Grenada|GD|1473;Guadeloupe|GP|590;Guam|GU|1671;Guatemala|GT|502;Guinea|GN|224;Guinea-Bissau|GW|245;Guyana|GY|592;Haiti|HT|509;Honduras|HN|504;Hong Kong|HK|852;Hungary|HU|36;Iceland|IS|354;Indonesia|ID|62;Iran|IR|98;Iraq|IQ|964;Ireland|IE|353;Israel|IL|972;Italy|IT|39;Jamaica|JM|1876;Japan|JP|81;Jordan|JO|962;Kazakhstan|KZ|7;Kenya|KE|254;Kiribati|KI|686;Kosovo|XK|383;Kuwait|KW|965;Kyrgyzstan|KG|996;Laos|LA|856;Latvia|LV|371;Lebanon|LB|961;Lesotho|LS|266;Liberia|LR|231;Libya|LY|218;Liechtenstein|LI|423;Lithuania|LT|370;Luxembourg|LU|352;Macau|MO|853;Madagascar|MG|261;Malawi|MW|265;Malaysia|MY|60;Maldives|MV|960;Mali|ML|223;Malta|MT|356;Marshall Islands|MH|692;Martinique|MQ|596;Mauritania|MR|222;Mauritius|MU|230;Mayotte|YT|262;Mexico|MX|52;Micronesia|FM|691;Moldova|MD|373;Monaco|MC|377;Mongolia|MN|976;Montenegro|ME|382;Montserrat|MS|1664;Morocco|MA|212;Mozambique|MZ|258;Myanmar|MM|95;Namibia|NA|264;Nauru|NR|674;Nepal|NP|977;Netherlands|NL|31;New Caledonia|NC|687;New Zealand|NZ|64;Nicaragua|NI|505;Niger|NE|227;Nigeria|NG|234;North Korea|KP|850;North Macedonia|MK|389;Norway|NO|47;Oman|OM|968;Pakistan|PK|92;Palau|PW|680;Palestine|PS|970;Panama|PA|507;Papua New Guinea|PG|675;Paraguay|PY|595;Peru|PE|51;Philippines|PH|63;Poland|PL|48;Portugal|PT|351;Puerto Rico|PR|1787;Qatar|QA|974;Reunion|RE|262;Romania|RO|40;Russia|RU|7;Rwanda|RW|250;Saint Kitts and Nevis|KN|1869;Saint Lucia|LC|1758;Saint Vincent and the Grenadines|VC|1784;Samoa|WS|685;San Marino|SM|378;Sao Tome and Principe|ST|239;Saudi Arabia|SA|966;Senegal|SN|221;Serbia|RS|381;Seychelles|SC|248;Sierra Leone|SL|232;Singapore|SG|65;Sint Maarten|SX|1721;Slovakia|SK|421;Slovenia|SI|386;Solomon Islands|SB|677;Somalia|SO|252;South Africa|ZA|27;South Korea|KR|82;South Sudan|SS|211;Spain|ES|34;Sri Lanka|LK|94;Sudan|SD|249;Suriname|SR|597;Sweden|SE|46;Switzerland|CH|41;Syria|SY|963;Taiwan|TW|886;Tajikistan|TJ|992;Tanzania|TZ|255;Thailand|TH|66;Timor-Leste|TL|670;Togo|TG|228;Tonga|TO|676;Trinidad and Tobago|TT|1868;Tunisia|TN|216;Turkey|TR|90;Turkmenistan|TM|993;Turks and Caicos Islands|TC|1649;Tuvalu|TV|688;Uganda|UG|256;Ukraine|UA|380;United Arab Emirates|AE|971;United Kingdom|GB|44;United States|US|1;Uruguay|UY|598;US Virgin Islands|VI|1340;Uzbekistan|UZ|998;Vanuatu|VU|678;Vatican City|VA|39;Venezuela|VE|58;Vietnam|VN|84;Yemen|YE|967;Zambia|ZM|260;Zimbabwe|ZW|263'.split(';').map(function (r) { r = r.split('|'); return [r[2], r[1], r[0]]; }));
  var CODES = {}; CC.forEach(function (c) { CODES[c[0]] = 1; });
  /* the country shown when a saved number's code is shared (+1, +7, +44…) */
  var PREFER = { '1': 'US', '7': 'RU', '39': 'IT', '44': 'GB', '47': 'NO', '61': 'AU', '262': 'RE', '590': 'GP', '599': 'CW' };
  /* the picker's value ("91 IN", or "OTHER") and the number typed → the number as it's kept */
  function phoneJoin(cc, num) {
    var d = String(num || '').replace(/\D/g, ''), code = String(cc || '91 IN').split(' ')[0];
    if (!d) return '';
    if (cc === 'OTHER') return '+' + d;
    if (/^\s*(\+|00)/.test(String(num)) && d.indexOf(code) === 0) d = d.replace(/^0*/, '').slice(code.length);   /* typed the code again */
    else if (code === '91' && d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    if (code !== '39') d = d.replace(/^0+/, '');   /* the 0 dialled inside a country (Italy keeps it) */
    return '+' + code + ' ' + d;
  }
  /* a number as it's kept → { cc, num } for the picker and the box. Older answers have no code:
     a 10-digit number is taken as Indian. */
  function phoneSplit(v) {
    v = String(v || '').trim(); var m = /^\+(\d{1,4})\s+([\d\s()-]+)$/.exec(v);
    if (m && CODES[m[1]]) {
      var iso = PREFER[m[1]] || CC.filter(function (c) { return c[0] === m[1]; })[0][1];
      return { cc: m[1] + ' ' + iso, num: m[2].replace(/\D/g, '') };
    }
    if (/^\+/.test(v)) return { cc: 'OTHER', num: v.replace(/[^\d+]/g, '') };
    return { cc: '91 IN', num: v.replace(/\D/g, '') };
  }
  /* check a number and tidy it: { v: "+91 9876543210", err: '' } (err says what's wrong) */
  function phone(v) {
    v = String(v == null ? '' : v).trim().slice(0, 30);
    if (!v) return { v: '', err: 'Add a phone number.' };
    var m = /^\+(\d{1,4})\s+([\d\s()-]+)$/.exec(v), d;
    if (m) {
      d = m[2].replace(/\D/g, ''); if (m[1] !== '39') d = d.replace(/^0+/, '');
      if (!CODES[m[1]]) return { v: v, err: 'Pick the phone number’s country code from the list.' };
      if (m[1] === '91') return /^[2-9]\d{9}$/.test(d) ? { v: '+91 ' + d, err: '' } : { v: v, err: 'Enter a 10-digit Indian phone number.' };
      return d.length >= 4 && m[1].length + d.length >= 8 && m[1].length + d.length <= 15 ? { v: '+' + m[1] + ' ' + d, err: '' } : { v: v, err: 'That phone number is too short or too long for its country code.' };
    }
    d = v.replace(/[\s()-]/g, '');
    if (/^\+\d{8,15}$/.test(d)) return { v: d, err: '' };
    if (/^[2-9]\d{9}$/.test(d)) return { v: '+91 ' + d, err: '' };   /* an older answer, without a code */
    return { v: v, err: /^\+/.test(d) ? 'Type the full phone number with its country code, like +255 712 345 678.' : 'Add the country code and the phone number.' };
  }

  /* ---------- video links: YouTube or Vimeo ---------- */
  /* a link → { site: 'youtube' | 'vimeo', id } (what the page needs to play it), or null */
  function videoLink(u) {
    var m, s = String(u || '').trim();
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    var h; try { h = new URL(s); } catch (e) { return null; }
    var host = h.hostname.replace(/^(www\.|m\.)/, '');
    if (host === 'youtu.be' && (m = /^\/([\w-]{11})/.exec(h.pathname))) return { site: 'youtube', id: m[1] };
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (h.pathname === '/watch' && /^[\w-]{11}$/.test(h.searchParams.get('v') || '')) return { site: 'youtube', id: h.searchParams.get('v') };
      if ((m = /^\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(h.pathname))) return { site: 'youtube', id: m[1] };
    }
    if ((host === 'vimeo.com' || host === 'player.vimeo.com') && (m = /^\/(?:video\/|channels\/[\w-]+\/|groups\/[\w-]+\/videos\/)?(\d{5,12})(?:\/|$)/.exec(h.pathname))) return { site: 'vimeo', id: m[1] };
    return null;
  }

  function toHttps(l) { l = trim(l, 500); if (l && !/^https?:\/\//i.test(l)) l = 'https://' + l.replace(/^\/+/, ''); return l.replace(/^http:\/\//i, 'https://'); }

  /* Check one form's answers. body: { <k>: value, ..., photos: { <kind>: count } }
     A place answer is { lat, lng, link }.
     Returns { errors: [..], data: { <k>: cleaned value }, photos: { <kind>: count }, bad: [k of each field that failed] }.
     Used by the page before sending and by the server again. */
  function check(key, body) {
    var f = Object.prototype.hasOwnProperty.call(FORMS, key) ? FORMS[key] : null, e = [], d = {}, ph = {}, bad = [], fields = {};
    /* each message also goes under its question (fields: key → messages), so the page can show it there */
    function fail(x, msg) { e.push(msg); if (bad.indexOf(x.k) < 0) bad.push(x.k); (fields[x.k] = fields[x.k] || []).push(msg); }
    if (!f) return { errors: ['Unknown form.'], data: d, photos: ph, bad: bad, fields: fields };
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
        var least = x.min || (x.req ? 2 : 0);
        if (x.req && !v) fail(x, err || 'Add ' + label(x).toLowerCase() + '.');
        else if (v && v.length < least) fail(x, x.min && x.min === x.max && err ? err : label(x) + ': write at least ' + least + ' characters (you have ' + v.length + ').');   /* an exact length (a GSTIN) keeps its own message */
      } else if (x.t === 'email') {
        v = trim(v, 120).toLowerCase(); d[x.k] = v;
        if ((x.req || v) && !EMAIL.test(v)) fail(x, err || 'Add a valid email.');
      } else if (x.t === 'phone') {
        var pv = phone(v); d[x.k] = pv.err ? trim(v, 30) : pv.v;
        if ((x.req || trim(v)) && pv.err) fail(x, trim(v) ? pv.err : (err || pv.err));
      } else if (x.t === 'number' || x.t === 'money') {
        var raw = String(v == null ? '' : v).replace(x.t === 'money' ? /[,\s₹]/g : /\s/g, ''), num = raw === '' ? NaN : Number(raw);
        var okNum = isFinite(num) && Math.floor(num) === num && num >= (x.min || 0) && num <= (x.max || 1e9);
        d[x.k] = okNum ? num : null;
        if ((x.req || raw !== '') && !okNum) fail(x, err || label(x) + ': a whole number.');
        /* atLeast: this number can't be smaller than an earlier one (maximum seats vs minimum sign-ups) */
        else if (okNum && x.atLeast && d[x.atLeast] != null && num < d[x.atLeast]) fail(x, label(x) + ' can’t be fewer than ' + label(all(f).filter(function (y) { return y.k === x.atLeast; })[0]).toLowerCase() + '.');
      } else if (x.t === 'url') {
        v = toHttps(v); d[x.k] = v;
        if ((x.req && !v) || (v && !URL1.test(v))) fail(x, v ? label(x) + ': a full web address, starting with https://' : (err || 'Add ' + label(x).toLowerCase() + '.'));
      } else if (x.t === 'links') {
        var list = (Array.isArray(v) ? v : []).map(function (l) { return toHttps(String(l).slice(0, 300)); }).filter(Boolean).slice(0, 6);
        d[x.k] = list;
        if (x.req && !list.length) fail(x, err || 'Add at least one link.');
        if (list.some(function (l) { return !URL1.test(l); })) fail(x, 'Each link should be a full web address, starting with https://');
        else if (x.video && list.some(function (l) { return !videoLink(l); })) fail(x, label(x) + ': use links to videos on YouTube or Vimeo.');
      } else if (x.t === 'people') {
        var ppl = (Array.isArray(v) ? v : []).slice(0, 30).map(function (p) {
          p = p && typeof p === 'object' ? p : {};
          var pv = phone(p.phone), o = { name: trim(p.name, 80), email: trim(p.email, 120).toLowerCase(), phone: pv.err ? trim(p.phone, 30) : pv.v };
          o._perr = trim(p.phone) ? pv.err : 'Add a phone number.';
          /* more: a co-host's links, a few lines and whether their photo has arrived (all optional) */
          if (x.more) { o.links = (Array.isArray(p.links) ? p.links : []).map(function (l) { return toHttps(String(l).slice(0, 300)); }).filter(Boolean).slice(0, 4); o.bio = trim(p.bio, 800); o.photo = p.photo === true; }
          return o;
        }).filter(function (p) { return p.name || p.email || p.phone; });
        d[x.k] = ppl;
        if (x.req && ppl.length < (x.min || 1)) fail(x, err || 'Add the ' + (x.one || 'person').toLowerCase() + '’s name, email and phone.');
        if (ppl.length > (x.max || 8)) fail(x, label(x) + ': ' + (x.max || 8) + ' at most.');
        if (x.kind) { var pn = +((body.photos || {})[x.kind]) || 0; ph[x.kind] = pn; if (pn > 3 * (x.max || 8)) fail(x, label(x) + ': too many photos.'); }
        ppl.forEach(function (p, i) {
          var who = (x.one || 'Person') + ' ' + (i + (x.from || 1)), pe = p._perr; delete p._perr;
          if (p.name.length < 2) fail(x, who + ': add their name.');
          if (!EMAIL.test(p.email)) fail(x, who + ': add a valid email.');
          if (pe) fail(x, who + ': ' + pe.charAt(0).toLowerCase() + pe.slice(1));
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
    if (body.consent !== true) fail({ k: 'consent' }, 'Tick the box to say we may contact you.');
    return { errors: e, data: d, photos: ph, bad: bad, fields: fields };
  }

  /* is the form still open on this day? (YYYY-MM-DD, India time) */
  function isOpen(key, today) { var f = FORMS[key]; return !!f && (!f.closes || today <= f.closes); }
  /* today's date in India, YYYY-MM-DD */
  function todayIST(now) { return new Date((now || Date.now()) + 5.5 * 3600e3).toISOString().slice(0, 10); }

  var api = { forms: FORMS, awards: AWARDS, stallKinds: STALL_KINDS, stallDays: STALL_DAYS, isOpen: isOpen, todayIST: todayIST, check: check, fields: all, coordsFromLink: coordsFromLink, inIndia: inIndia,
    countryCodes: CC, phone: phone, videoLink: videoLink, phoneJoin: phoneJoin, phoneSplit: phoneSplit };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MBC_FORMS = api;
})(this);
