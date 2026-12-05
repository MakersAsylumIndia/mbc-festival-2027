/* =====================================================================
   PRICES + PASSES for Make Break Create 2027. Prices are in rupees.

   One copy, used twice:
   - the tickets page shows these prices,
   - the payment server (netlify/functions) charges from this same file,
     so a price changed here changes what Razorpay charges.
   Change a price here, then push to GitHub; Netlify redeploys both.
   ===================================================================== */
(function (root) {
  var TICKETS = {
    earlyBirdEnds: '2026-12-15T23:59:59+05:30',
    /* Early-bird residents may book now and pick their Studio Experiment (residency) later, on
       My pass. The deadline is softBy; anyone who misses it gets a grace period until pickBy.
       Once picked it's locked; only the team can change it (in Airtable). After pickBy the
       team assigns one to anyone who still hasn't picked.
       Reminder emails: 7 days and 1 day before softBy, and the day before pickBy (grace). */
    residency: { softBy: '2026-12-21', pickBy: '2026-12-23', notChosen: 'Not chosen yet (pick by 21 Dec)' },
    /* Passes nobody has claimed yet (claiming = logging in on My pass once) get a reminder
       email this many days before the pass's first day: residents from 18 Jan, day passes
       from their Festival day. After the last reminder the admins get a list. */
    claimReminders: { daysBefore: [21, 14, 7, 3] },
    /* Proposals for Studio Experiments (residencies), from apply.html. They go to the Airtable
       table Residency applications for the team to review; nothing goes live from there.
       The form closes after closes (India time). workPhotos: none, or between min and max. */
    applications: { closes: '2026-12-24', workPhotos: { min: 4, max: 10 } },
    /* Studios and spaces offered for Studio Experiments, from host.html. They go to the
       Airtable table Space offers for the team to review; nothing goes live from there.
       photos: how many pictures of the space (required). centre: where the map opens
       (Moira). facilities: the tick boxes; they must match the Facilities choices in Airtable. */
    spaces: { closes: '2026-12-24', photos: { min: 2, max: 10 }, centre: [15.6093, 73.8495], zoom: 13,
      facilities: ['Wi-Fi', 'Power backup', 'Projector or screen', 'Electronics bench', '3D printers', 'Laser cutter', 'CNC',
        'Woodworking tools', 'Metalworking tools', 'Sewing machines or looms', 'Kitchen', 'Toilets', 'Outdoor space', 'Parking', 'Step-free access'] },
    resident: { label: 'Resident pass', early: 25000, full: 35000, max: 10,
      /* ages are worked out on the first day. Residents must be 13+; under-13s come free as children */
      ages: { minResident: 13, adultAge: 18, ageOn: '2027-01-18' },
      text: 'All 7 days, 18–24 Jan. Five days in a Studio Experiment, then The Festival. Add a meal pass or a founder bed for each person in step 2.' },
    children: { max: 6 },
    /* the last day for a refund (less Razorpay's fee), as in refunds.html; after it, no refunds */
    refundsUntil: '2026-12-21',
    festival: [
      /* cap: how many Festival day passes can be sold for that day in total (null = no limit).
         A "both days" pass counts on Saturday and on Sunday. */
      { id: 'sat',  label: 'Saturday 23 Jan', price: 300, max: 20, cap: null },
      { id: 'sun',  label: 'Sunday 24 Jan',   price: 300, max: 20, cap: null },
      { id: 'both', label: 'Both days',       price: 500, max: 20 }
    ],
    festivalText: 'Maker Market, showcases, workshops, music and the Maker Awards, plus a free LED badge kit. Also sold at the gate.',
    addons: [
      { id: 'meal', label: 'Meal pass', price: 4200, per: 'Breakfast + lunch, all 7 days' },
      { id: 'stay', label: 'Founder bed', price: 35000, per: 'Stay with the founders, 7 nights', bedsLeft: 20 }   /* 20 beds in total */
    ],
    /* Studio Experiments: only the STARTING list. The real one comes from the Airtable table
       "Live residencies" (netlify/lib/catalog.mjs) and replaces this a few minutes after the
       site goes live: change residencies in Airtable, not here. Position = the row's No. */
    experiments: [
      { name: 'Experiment 01', theme: 'Electronics + light',      taken: 0, cap: 12 },
      { name: 'Experiment 02', theme: 'Textiles + soft circuits', taken: 0, cap: 10 },
      { name: 'Experiment 03', theme: 'Clay + fire',              taken: 0, cap: 8 },
      { name: 'Experiment 04', theme: 'Kinetic machines',         taken: 0, cap: 15 },
      { name: 'Experiment 05', theme: 'Repair + rebuild',         taken: 0, cap: 12 }
    ],
    /* What the team app scans at the venue (rules in site/checkin-rules.js).
       days     the days a checkpoint is open (default: the festival week, 18–24 Jan)
       at       the time window, India time, used to pick the checkpoint by itself during
                the event: the first one in autoOrder whose window covers the time now
       once     scanned once in the whole event, not once a day (founder beds)
       Meals: a meal pass covers them, otherwise the person pays `walkIn` rupees on the
       spot (confirmed 4 Dec 2026). Resident passes (and children) are valid every day,
       The Festival included; day passes only on their day. */
    days: ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24'],
    festivalDays: { sat: ['2027-01-23'], sun: ['2027-01-24'], both: ['2027-01-23', '2027-01-24'] },
    checkpoints: [
      { id: 'bedin',     label: 'Founder bed check-in',  short: 'BED|IN',      bed: true, once: true, at: ['00:00', '24:00'], autoDays: ['2027-01-17'],
        days: ['2027-01-17', '2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24', '2027-01-25'] },
      { id: 'breakfast', label: 'Breakfast',             short: 'BREAK-|FAST', meal: true, walkIn: 250, at: ['08:00', '09:30'] },
      { id: 'am',        label: 'Morning activity',      short: 'MORN-|ING',   at: ['06:00', '08:00'] },
      { id: 'studio',    label: 'Studio attendance',     short: 'STU-|DIO',    studio: true, at: ['09:30', '17:30'],
        days: ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22'] },
      { id: 'lunch',     label: 'Lunch',                 short: 'LUNCH',        meal: true, walkIn: 350, at: ['13:00', '14:30'] },
      { id: 'pm',        label: 'Evening activity',      short: 'EVEN-|ING',   at: ['17:30', '24:00'] },
      { id: 'entry',     label: 'Festival entry',        short: 'FESTI-|VAL',  at: ['09:30', '18:00'],
        days: ['2027-01-23', '2027-01-24'] },
      { id: 'bedout',    label: 'Founder bed check-out', short: 'BED|OUT',     bed: true, once: true, at: ['00:00', '24:00'], autoDays: ['2027-01-25'],
        days: ['2027-01-17', '2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24', '2027-01-25'] }
    ],
    /* Times follow the agenda (Festival agenda artifact, 4 Dec 2026), India time.
       Earlier in this list wins when windows overlap: on Festival days the gate comes before lunch.
       Bed check-in is picked by itself only on the 17th, check-out only on the 25th (autoDays). */
    autoOrder: ['entry', 'breakfast', 'lunch', 'studio', 'am', 'pm', 'bedin', 'bedout']
    /* Coupon codes are NOT here: they live in Netlify's environment settings
       (MBC_COUPONS), so nobody can read them from the website. */
  };
  if (typeof module === 'object' && module.exports) module.exports = TICKETS;
  else root.MBC_TICKETS = TICKETS;
})(this);
