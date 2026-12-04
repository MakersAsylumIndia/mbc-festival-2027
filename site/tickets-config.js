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
    resident: { label: 'Resident pass', early: 25000, full: 35000, max: 10,
      /* ages are worked out on the first day. Residents must be 13+; under-13s come free as children */
      ages: { minResident: 13, adultAge: 18, ageOn: '2027-01-18' },
      text: 'All 7 days, 18–24 Jan. Five days in a Studio Experiment, then The Festival. Add a meal pass or a founder bed for each person in step 2.' },
    children: { max: 6 },
    festival: [
      { id: 'sat',  label: 'Saturday 23 Jan', price: 300, max: 20 },
      { id: 'sun',  label: 'Sunday 24 Jan',   price: 300, max: 20 },
      { id: 'both', label: 'Both days',       price: 500, max: 20 }
    ],
    festivalText: 'Maker Market, showcases, workshops, music and the Maker Awards, plus a free LED badge kit. Also sold at the gate.',
    addons: [
      { id: 'meal', label: 'Meal pass', price: 4200, per: 'Breakfast + lunch, all 7 days' },
      { id: 'stay', label: 'Founder bed', price: 35000, per: 'Stay with the founders, 7 nights', bedsLeft: 20 }   /* 20 beds in total */
    ],
    /* Studio Experiments: same list as the homepage. `cap` is the number of seats;
       the server counts paid bookings against it. `taken` is only for display. */
    experiments: [
      { name: 'Experiment 01', theme: 'Electronics + light',      taken: 0, cap: 12 },
      { name: 'Experiment 02', theme: 'Textiles + soft circuits', taken: 0, cap: 10 },
      { name: 'Experiment 03', theme: 'Clay + fire',              taken: 0, cap: 8 },
      { name: 'Experiment 04', theme: 'Kinetic machines',         taken: 0, cap: 15 },
      { name: 'Experiment 05', theme: 'Repair + rebuild',         taken: 0, cap: 12 }
    ]
    /* Coupon codes are NOT here: they live in Netlify's environment settings
       (MBC_COUPONS), so nobody can read them from the website. */
  };
  if (typeof module === 'object' && module.exports) module.exports = TICKETS;
  else root.MBC_TICKETS = TICKETS;
})(this);
