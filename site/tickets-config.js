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
    earlyBirdEnds: '2026-12-31T23:59:59+05:30',
    /* Early-bird residents may book now and pick their two Studio Experiments (residencies) later, on
       My pass. The deadline is softBy; anyone who misses it gets a grace period until pickBy.
       Once picked it's locked; only the team can change it (in Airtable). After pickBy the
       team assigns one to anyone who still hasn't picked.
       Reminder emails: 7 days and 1 day before softBy, and the day before pickBy (grace).
       softBy = pickBy (4 Jan) means no grace period: picking closes at the end of 4 Jan. */
    residency: { softBy: '2027-01-04', pickBy: '2027-01-04', notChosen: 'Not chosen yet (pick by 4 Jan)',
      /* hosts get one free residency in the half of the day they don't host (netlify/lib/hostpick.mjs).
         true: each host is emailed about it once. false: no email, they just see it on My pass. */
      hostInvite: true },
    /* Passes nobody has claimed yet (claiming = logging in on My pass once) get a reminder
       email this many days before the pass's first day: residents from 18 Jan, day passes
       from their Festival day. After the last reminder the admins get a list. */
    claimReminders: { daysBefore: [21, 14, 7, 3] },
    /* The forms (Studio Experiment proposals, studio offers, nominations, speakers, volunteers,
       partners) and their closing dates are in forms-config.js. */
    /* Two kinds of Resident pass, chosen per person: two Studio Experiments (mornings and afternoons;
       beforeGst) or just one, with the other half of each day free (one.beforeGst).
       Resident passes are priced plus GST: change the price in beforeGst. What the buyer pays (early
       and full, GST included) is worked out from it at the end of this file, with the GST % in
       revenueShare. Every other price here already includes GST. */
    resident: { label: 'Resident pass', beforeGst: { early: 25000, full: 33500 }, max: 10,
      one: { label: 'Resident pass · one Studio Experiment', beforeGst: { early: 15000, full: 23500 } },
      /* ages are worked out on the first day. Residents are 18+. Residents aged 13–17 need an adult
         resident (18+) in the same order, and can only join Studio Experiments ticked "Open to 13–17"
         in Airtable (Live residencies). Under-13s come free as children. */
      ages: { minResident: 13, adultAge: 18, ageOn: '2027-01-18' },
      text: 'All 7 days, 18–24 Jan. Five days in two Studio Experiments (one every morning, one every afternoon), or in just one with the other half of each day free, then The Festival.' },
    children: { max: 6 },
    /* a Maker Market stall at The Festival (23-24 Jan), per day. Paid only once the team approves
       the stall (the form is market.html; the pay page is stall.html). */
    stall: { perDay: 1500 },
    /* Razorpay's payment fee. false: it comes out of what we receive (prices are all the buyer pays).
       true: Razorpay's "Convenience Fee" model is switched on for our account (only Razorpay Support
       can do that), so Razorpay adds its fee at checkout, on top of the price. Set this to true once
       they have: it only changes the wording on the tickets, stall and terms pages. The payment
       checks accept either way. Prices still include GST. */
    convenienceFee: false,
    /* How a Resident pass is shared, in %: each of the resident's two Studio Experiment hosts
       (morning and afternoon) gets eachHost, then community events and Maker's Asylum (managing
       and marketing the festival). Must add up to 100. Shown to hosts on the apply form. Worked
       out on the pass price after any discount, less the GST inside it (gst, in %); add-ons
       aren't shared. A host's share covers their venue fee and materials. */
    revenueShare: { eachHost: 30, community: 20, makersAsylum: 20, gst: 18 },
    /* the last day for a refund (less Razorpay's fee), as in refunds.html; after it, no refunds */
    refundsUntil: '2027-01-11',
    festival: [
      /* cap: how many Festival day passes can be sold for that day in total (null = no limit).
         A "both days" pass counts on Saturday and on Sunday. */
      { id: 'sat',  label: 'Saturday 23 Jan', price: 300, max: 20, cap: null },
      { id: 'sun',  label: 'Sunday 24 Jan',   price: 300, max: 20, cap: null },
      { id: 'both', label: 'Both days',       price: 500, max: 20 }
    ],
    festivalText: 'Maker Market, showcases, workshops, music and the Maker Awards, plus a free LED badge kit. Also sold at the gate.',
    /* Meal passes and founder beds: false hides them on the home page, the tickets page and in Ask MBC,
       and the payment server refuses them. true puts them back on sale there. The wording in terms.html,
       refunds.html, delivery.html, privacy.html and forms-config.js was taken out by hand (26 Dec 2026):
       bring it back from git if they return. The scanner has no meal checkpoints any more, so meal passes
       would need those back too. Free passes from the team page can still include a founder bed. */
    addonsOnSale: false,
    addons: [
      { id: 'meal', label: 'Meal pass', price: 4200, per: 'Breakfast + lunch, all 7 days' },
      { id: 'stay', label: 'Founder bed', price: 35000, per: 'Stay with the founders, 7 nights', bedsLeft: 20 }   /* 20 beds in total. Not for orders with anyone under 18 (a child, or a resident aged 13–17): they arrange their own stay */
    ],
    /* Studio Experiments: only the STARTING list. The real one comes from the Airtable table
       "Live residencies" (netlify/lib/catalog.mjs) and replaces this a few minutes after the
       site goes live: change residencies in Airtable, not here. Position = the row's No.
       slot: 'am' (Morning, 9 AM to 1 PM) or 'pm' (Afternoon, 2:30 to 6:30 PM), every day
       Mon 18 to Fri 22 Jan. Each resident picks one of each: two residencies of 20 hours each (4 hours a day).
       Every studio hosts one morning and one afternoon Studio Experiment with the same seats,
       so the morning seats and the afternoon seats are equal (here 32 + 32): Resident passes stop
       selling when the smaller slot is full, and the admins get an email when they differ. */
    /* How many Resident passes can be sold. While residencies are still being added, a set number
       (buyers choose "Decide later" and pick on My pass once more are live). 0 = no set number:
       the seats of the smaller slot (mornings or afternoons) of the live residencies. */
    residentPasses: 50,
    experiments: [
      /* three studios, each with a morning and an afternoon Studio Experiment of the same size */
      { name: 'Experiment 01', theme: 'Electronics + light',      taken: 0, cap: 12, slot: 'am' },
      { name: 'Experiment 02', theme: 'Textiles + soft circuits', taken: 0, cap: 12, slot: 'pm' },
      { name: 'Experiment 03', theme: 'Clay + fire',              taken: 0, cap: 8,  slot: 'am' },
      { name: 'Experiment 04', theme: 'Kinetic machines',         taken: 0, cap: 8,  slot: 'pm' },
      { name: 'Experiment 05', theme: 'Repair + rebuild',         taken: 0, cap: 12, slot: 'am' },
      { name: 'Experiment 06', theme: 'Sound + signal',           taken: 0, cap: 12, slot: 'pm' }
    ],
    /* What the team app scans at the venue (rules in site/checkin-rules.js).
       days     the days a checkpoint is open (default: the festival week, 18–24 Jan)
       at       the time window, India time, used to pick the checkpoint by itself during
                the event: the first one in autoOrder whose window covers the time now
       once     scanned once in the whole event, not once a day (founder beds)
       No meals: the festival sells no food, and people pay for their own at the community
       breakfasts and lunches (decided 26 Dec 2026). Resident passes (and children) are valid every day,
       The Festival included; day passes only on their day. */
    days: ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24'],
    festivalDays: { sat: ['2027-01-23'], sun: ['2027-01-24'], both: ['2027-01-23', '2027-01-24'] },
    checkpoints: [
      { id: 'bedin',     label: 'Founder bed check-in',  short: 'Bed|in',      bed: true, once: true, at: ['00:00', '24:00'], autoDays: ['2027-01-17'],
        days: ['2027-01-17', '2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24', '2027-01-25'] },
      { id: 'am',        label: 'Morning activity',      short: 'Morn-|ing',   at: ['06:00', '07:15'] },
      { id: 'studio',    label: 'Studio attendance',     short: 'Stu-|dio',    studio: true, at: ['08:45', '18:30'],
        days: ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22'] },
      { id: 'pm',        label: 'Evening activity',      short: 'Even-|ing',   at: ['18:30', '24:00'] },
      { id: 'entry',     label: 'Festival entry',        short: 'Festi-|val',  at: ['09:30', '18:00'],
        days: ['2027-01-23', '2027-01-24'] },
      { id: 'bedout',    label: 'Founder bed check-out', short: 'Bed|out',     bed: true, once: true, at: ['00:00', '24:00'], autoDays: ['2027-01-25'],
        days: ['2027-01-17', '2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24', '2027-01-25'] }
    ],
    /* Times follow the agenda (Festival agenda artifact, 4 Dec 2026), India time.
       Earlier in this list wins when windows overlap: so keep 'entry' (the gate, Festival days) first.
       Bed check-in is picked by itself only on the 17th, check-out only on the 25th (autoDays). */
    autoOrder: ['entry', 'studio', 'am', 'pm', 'bedin', 'bedout']
    /* Coupon codes are NOT here: they live in Netlify's environment settings
       (MBC_COUPONS), so nobody can read them from the website. */
  };
  /* early: 25,000 + 18% = 29,500; full: 33,500 + 18% = 39,530. One Studio Experiment: early
     15,000 + 18% = 17,700; full 23,500 + 18% = 27,730. This is what Razorpay charges. */
  ['early', 'full'].forEach(function (k) {
    [TICKETS.resident, TICKETS.resident.one].forEach(function (p) { p[k] = Math.round(p.beforeGst[k] * (100 + TICKETS.revenueShare.gst) / 100); });
  });
  if (typeof module === 'object' && module.exports) module.exports = TICKETS;
  else root.MBC_TICKETS = TICKETS;
})(this);
