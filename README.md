# Make Break Create 2027

Website for **Make Break Create 2027**, a Maker's Asylum festival in Moira, Goa (18–24 Jan 2027).

## What's here

- `site/index.html` is the homepage, with its styles and scripts inside it. Its photos are in `site/home/`. Visitors choose their two Studio Experiments and add-ons there, and `site/week-link.js` carries those choices to the tickets page. It has a dark mode (shared with the other pages) and a circuit board whose switches light Make, Break and Create.
- Every page except the home page shares one look, `site/theme.css` (colours, light and dark, type, buttons, header, footer), and one phone menu, `site/menu.js`. The home page has its own styles in `site/index.html`.
- The Maker's Asylum logo sits top left on every page and in the footer (styled in `site/theme.css`, files `site/ma-logo*.png` and `site/ma-symbol*.png`, from the Maker's Asylum style guide on Frontify). Phones show the symbol only. In the dark theme the header shows the plain white logo.
- Studio Experiments, seats, people, speakers, nominees and partners on the homepage come from Airtable; prices and dates from `site/tickets-config.js`; a form leaves the list when its closing date in `site/forms-config.js` passes. The "you take home" lines are typed by hand in `TAKE` near the bottom of the file, by residency number.
- `site/experiments.html` and `site/speakers.html` show one Studio Experiment (or speaker) at a time, with a list to jump straight to any other (a side list on wide screens, a strip on phones), previous/next, arrow keys and swipe. A link like `experiments.html#3` opens No. 3; the homepage cards and map pins link there. Shared bits: `site/kit.js` and `site/browse.css`.
- `site/festival.html` (The Festival line-up) and `site/awards.html` (Maker Awards) are described below. The pages for the programme, Studio Experiments, speakers, The Festival and the awards share a menu across the top on wide screens.
- `site/programme.html` is the whole week on one scrolling page (no tapping through days), with the daily rhythm of a Studio Experiment day at the top and a strip of days that jumps to a day and follows the reading. During the festival it opens on today.

## Tickets and payments

- `site/tickets.html` is the ticket page; `site/tickets-config.js` holds the prices, used by both the page and the server.
- `netlify/functions/` takes payment through Razorpay. Paid orders are kept in Netlify Blobs and copied to the Airtable base **MBC Festival 2027** (tables Orders, Residents, Children, Day passes).
- Run the checks with `npm test` (no network, no real keys).
- Tickets are issued only once Razorpay has collected ("captured") the money. The website collects each approved payment itself (only its own orders, only the exact amount), so Razorpay's automatic capture setting doesn't matter. If that fails, the 10-minute background job tries again.
- A payment is confirmed by the buyer's browser and by Razorpay's webhook; whichever comes first does the work, and a bad connection after paying doesn't lose the order. Every 10 minutes `netlify/functions/reconcile.mjs` also asks Razorpay about orders nobody confirmed, finishes anything left half way, and retries Airtable if it was down.
- An order Airtable shows as **Needs check** was paid, but for something that had just sold out (two people paying for the last bed at the same moment), for someone who already had a pass, or for a different amount than its total. The admins (`MBC_ADMIN`) get an email about it. Sort it out with the buyer, or cancel and refund it on the Orders page (below). Its emails don't go out automatically if the email automations only run for "Paid".
- **All passes.** Admins open `site/passes.html` (linked at the top of the team scanner, with Orders and Free passes; each has a button back to the scanner): every pass issued, bought or given, one row per pass, filtered by role (Resident, Child, Day pass, host, space host, speaker, award nominee, stall holder, volunteer, guest) and status, searchable, and downloadable as a CSV. Read from `team-passes`.
- **Coupons.** The team adds codes in the Airtable table **Coupons**: Code, Label (shown on the bill and invoice), Discount %, Active, and Use limit (how many people it can cover, one per Resident Pass, on one order or several: 1 for one person, empty for no limit; an order with more passes than the code has left is turned down). A coupon takes its percentage off Resident Passes only (not Festival day passes, meal passes or founder beds), only once early bird pricing ends, and one code per order. The website fills in **Times used** (people covered; ones cancelled later still count) and, for codes with a Use limit, **Used on orders** (`netlify/lib/coupons.mjs`). Changes reach the website within about a minute.
- **Free passes.** Admins give someone a free pass on `site/free-passes.html` (`team-free-passes`).
- **Photos of people.** Every host, co-host, speaker, line-up act and person of the festival shows as a square with the face in the middle. The host, co-host and speaker forms open a crop window (`site/face-crop.js`: it finds the face in the browser with `site/vendor/face/`, and the person drags and zooms). Photos already on the site are cropped by admins on `site/photos.html` (`team-photos`: AUTO-CROP THE REST, then ADJUST any that look off). Crops are kept in Blobs (`lib/crops.mjs`) and served as `/residency-photo/<id>-c<n>`; USE THE ORIGINAL undoes one.
- **Orders, cancelling and refunding.** Admins (`MBC_ADMIN`) open `site/orders.html` (linked at the top of the team scanner): every paid order, searchable by reference, name, email or phone, with filters for Paid, Partly cancelled, Cancelled and Needs check (test orders hidden unless ticked). Open an order, tick the people dropping out (one, several or everyone), check the refund and confirm. The refund is filled in by the policy: what those people cost (their pass less their share of any coupon, plus their meal pass and founder bed), less their share of Razorpay's fee, split by value so the fee is only taken off once across all cancellations; ₹0 after `refundsUntil` in `site/tickets-config.js`. The amount can be changed for an exception. Children can't be left on a booking without an adult resident. Cancelling everyone left cancels the order. The refund goes through Razorpay; cancelled passes stop working at the scanner, their beds and seats go back on sale, the buyer sees them as cancelled on My pass, and the admins get an email. Airtable shows the order as **Partly cancelled** or **Cancelled** and fills **Cancelled on** on each cancelled person's row (Residents, Children, Day passes). A payment the bank approved but nobody collected can't be refunded (Razorpay releases it by itself), so the page suggests ₹0.
- A refund made directly in Razorpay still works: if it's everything except Razorpay's fee, or more, the order is cancelled; a smaller one leaves the passes working and emails the admins. Refunds made on the Orders page are recognised and left alone.
- Razorpay webhook events: `payment.captured`, `order.paid`, `refund.created` and `refund.processed`.
- Festival day passes can have a limit per day: `cap` in `festival` in `site/tickets-config.js` (`null` means no limit; a "both days" pass counts on each day).
- Test mode (`rzp_test_` keys) and Live mode (`rzp_live_` keys) keep separate stores, so test purchases never use up real seats or beds or lock anyone's email. Airtable matches residents, children and day passes on their Pass ID, so a leftover test row can't swallow a real ticket; still, delete the rows ticked **Test payment** before going live to keep the base tidy.
- **Airtable calls.** Airtable shows only one running total a month, so the website counts its own calls. Admins see them per day (India time), by job and by table, on `site/usage.html` (`team-usage`, `netlify/lib/usage.mjs`). `usage-rollup.mjs` adds up each finished day at 00:45 and writes the total to its log in Netlify. Every new Airtable request must go through `airFetch()`, or it isn't counted. Other tools that use the base aren't counted, so Airtable's own total can be higher.
- **Backups.** Once a day `netlify/functions/backup.mjs` copies orders, passes, people and check-ins into a separate Netlify Blobs store (`mbc-backups`) and keeps 14 days. It's still inside Netlify, so it guards against mistakes, not against losing the Netlify site.
- **Rate limits.** Each function allows a set number of calls per visitor per 10 minutes (`netlify/lib/limit.mjs`); the team scanner is counted per team member. More get "Too many tries". Addresses are only kept as a one-way hash.

Netlify environment variables (Site configuration → Environment variables). None of these go in the repo:

| Name | What it is |
| --- | --- |
| `RAZORPAY_KEY_ID` | Razorpay key id (`rzp_test_…` for Test mode) |
| `RAZORPAY_KEY_SECRET` | Razorpay key secret |
| `RAZORPAY_WEBHOOK_SECRET` | the secret you set on the Razorpay webhook |
| `AIRTABLE_TOKEN` | Airtable personal access token, scopes `data.records:read` + `data.records:write`, access to the MBC Festival 2027 base only |
| `MBC_SECRET` | a long random string (40+ characters) that signs QR codes, claim links and logins. Set it once: changing it breaks every QR code already sent |
| `MBC_TEAM` | team emails allowed in the scanner, separated by commas |
| `MBC_ADMIN` | team emails that can switch the scanner's test mode off (or back on) before the festival, see and cancel orders (`orders.html`), and get the website's alert emails; separated by commas |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | the mailbox that sends login codes and QR codes, e.g. `smtp.gmail.com`, `465`, `info@makersasylum.com` and an app password |
| `MAIL_FROM` | optional sender line, e.g. `Make Break Create 2027 <info@makersasylum.com>` |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | optional, WhatsApp Cloud API (Meta). Without them, WhatsApp is skipped |
| `WA_TPL_CODE`, `WA_TPL_PASS`, `WA_LANG` | optional, names of the approved WhatsApp templates (default `mbc_login_code`, `mbc_pass`, `en`) |
| `ANTHROPIC_API_KEY` | the Claude API key for the Ask MBC chat button (from console.anthropic.com → API keys). Without it the chat says it's unavailable |
| `CHAT_MODEL` | optional, the Claude model the chat uses (default `claude-opus-5-5`; `claude-sonnet-5-5` or `claude-haiku-5-5` cost less) |

## Passes, QR codes and the team scanner

- When an order is paid, every resident, child and day pass gets a pass ID (like `P-7K2QF9AM`). The pass email from Airtable carries a personal **claim link**.
- `site/pass.html` (My pass): the holder opens the link, gets a 6-digit code by email (and WhatsApp, if they turned it on), or logs in with the phone on their pass (the code comes on WhatsApp), and sees their QR code. Logins last 7 days on that device, then they log in again; logging out ends the session everywhere. On that first login the QR code is also emailed to them. Buyers log in to see their booking and fix a ticket's email or phone. Adult residents and buyers also see the children's QR codes.
- The QR code holds only the pass ID and a signature: no name, email or phone, and it can't be made without `MBC_SECRET`.
- `site/team.html` (team scanner): for emails in `MBC_TEAM`. Checkpoints: founder bed check-in and check-out (17–25 Jan, once each for the whole stay), morning activity, studio attendance (18–22 Jan, checked against the studio the resident booked), evening activity, and Festival entry (23–24 Jan only). Until 17 Jan the scanner is in **test mode**: the team picks any day and checkpoint, and scans are practice (kept apart from real ones, so nothing is used up; in Airtable they're ticked Test). An admin (`MBC_ADMIN`) can switch test mode off early from the scanner. From 17 Jan, or once test mode is off, the scanner is live: the day is today and the checkpoint follows India time (15 minutes' grace after a slot ends); only bed check-in and check-out can be picked by hand. The times follow the Festival agenda artifact and sit in `checkpoints` in `site/tickets-config.js` (rules in `site/checkin-rules.js`). Other checkpoints can be marked once per pass per day. There are no meal checkpoints: the festival sells no food, and at the community breakfasts and lunches everyone pays for their own. Every mark is copied to the Airtable table **Check-ins**.
- People turn WhatsApp updates on or off on My pass; that list is what live festival updates will go to.
- **Logging in with a phone number** needs WhatsApp switched on (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` and an approved `mbc_login_code` template). Without it, the page tells people to use their email. A number on more than one person's pass can't log in by phone (we wouldn't know whose account to open); they use their email. Text-message (SMS) codes would need an SMS provider, which isn't set up.
- **Role passes** (free, meals not included): hosts, space hosts, speakers, award nominees and volunteers get a pass once the team selects them. Every 30 minutes (`netlify/functions/role-passes.mjs`, rules in `netlify/lib/rolepasses.mjs`) the website reads who's selected and keeps the Airtable table **Role passes** up to date:
  - a Live residency: the proposal's host (Studio Experiment host) and its Studio's contact (Space host);
  - a Live row in Live speakers: the linked Speaker application;
  - a nomination ticked "Show on website": the nominator if it's their own project, otherwise the lead maker (maker 1 on the form; other makers don't get a pass automatically);
  - a volunteer with Status "Confirmed".
  The team adds rows by hand for anyone else (a co-host, an extra maker): Name, Email, Role, Status Active, and for hosts the Studio Experiment; leave Key empty. Unselected → the website sets the row to "Not selected"; "Cancelled" is the team's and the website never undoes it.
  Studio Experiment hosts and co-hosts also get **one free residency**, in the half of the day they don't host (`netlify/lib/hostpick.mjs`). They pick it on My pass by `residency.pickBy` in `site/tickets-config.js`; it's optional and takes a real seat. It shows in Role passes → **Free residency**: link another Live residency there to change it, or clear it to give the seat back (the website follows within about 30 minutes). Each host is emailed about it once; `residency.hostInvite: false` in `site/tickets-config.js` switches that email off.
  One pass per email, carrying every role (one QR code), emailed when it's made and again when a role is added. Days: hosts, space hosts and volunteers 18–24 Jan; speakers their talk day (Live speakers → Day) plus 23 and 24 Jan; award nominees 23 and 24 Jan. A host's pass also marks studio attendance at the studio they host. No founder bed. When someone has no Active row left, the pass stops working at the scanner. The website writes name, email and phone only when it adds a row, so the team can correct them in Airtable.
- **Unclaimed passes**: a pass is claimed when its holder logs in once. Holders who haven't get a reminder email with their claim link 21, 14, 7 and 3 days before their first day (18 Jan for residents, their Festival day for day passes). After that the admins get a list and the team follows up. Days are in `claimReminders` in `site/tickets-config.js`.

## Residency applications and Live residencies

Two Airtable tables, kept apart on purpose:

- **Residency applications**: proposals from the Apply page (`site/apply.html`, one of the forms below). Photos arrive already shrunk and turned into WebP in the applicant's browser. The applicant gets an email with their application ID. Nothing in this table is ever shown on the website. A host who says they have a space answers the same space questions as Host a studio; that space also lands in **Space offers**, with the same reference (APP-…), linked back to the proposal in **Residency application**.
- **Live residencies**: the Studio Experiments people can pick. The team creates a row once they've agreed the residency with the host. Link it to the application in **Application**: the host's name, host photo, workshop photos, outcome, bio, links and description are then used for anything left empty on the row.
  - **Outcome**, **About the host** and **Host links** (one per line; only https links are shown) are shown on `experiments.html`.
  - **Studio** links to the space in **Space offers**. Its name, description, facilities and photos are shown on the page; its address, map pin and contact never leave Airtable.
  - **Status**: *Draft* (being set up, not on the website), *Live* (on the website and bookable; needs a Name and a number in Morning seats or Afternoon seats), *Upcoming* (on the website as "coming soon": only its Name, Theme, Icon, Description and Slot show, and it can't be booked), *Hidden* (off the website; people already booked keep their seat).
  - **Morning seats** and **Afternoon seats**: how many people in each slot. A number above 0 means it runs in that slot (mornings 9 AM–1 PM, afternoons 2:30–6:30 PM); empty or 0 means it doesn't. A number in both runs it twice with the same host: a morning group and an afternoon group, each with its own seats (they can differ). It shows as one card with both groups' seats, it's in both pickers, and nobody can take it in both slots (the ticket form and My pass grey it out; in Airtable, the admins get a note if one resident has it in both columns). The host's My pass shows a list for each group. Use one row, not two. When a live residency starts or stops running in a slot, the admins get an email once, in case a number was typed by mistake.
  - **Slot** and **Seats** are the old way: they're only used on a row where Morning seats and Afternoon seats are both empty.
  - **No.** is the residency's permanent number. Bookings, seat counts and studio check-in use it. Don't delete a row someone has booked: set it to Hidden.
  - **Led by**: one person per line, `Name — role`. **What to bring**: one item per line. **Map X / Map Y** place the pin on the illustrated map (0–600 across, 0–400 down).
  - **Morning seats booked** and **Afternoon seats booked** are counted by Airtable from the Residents linked to the row (cancelled passes left out). **Total seats booked** adds them up.
  - **Minimum reached?** compares Total seats booked (both groups together) with the host's Minimum sign-ups from the application: *Yes*, or *No: N more needed*. Still *No* on 15 Jan: the residency is cancelled. Team only.
  - *Team notes* is never sent to the website.
- **How many Resident passes can be sold**: `residentPasses` in `site/tickets-config.js` (now 50) while residencies are still being added; buyers choose "Decide later" (until the early bird ends) and pick on My pass. Set it to 0 to go back to the seats of the smaller slot (mornings or afternoons) of the Live residencies.
- The website copies Live residencies every 10 minutes (`reconcile.mjs`), and whenever a page loads and the copy is more than 15 minutes old (`residencies.mjs`). So a new or changed row shows on the homepage, the tickets page, My pass and the team scanner within a few minutes.
- Residents → **Residency** links to Live residencies, so every row in that table appears in its dropdown on its own; nobody adds options by hand. (The old *Studio Experiment (old, not used)* column can be deleted.)
- Photos: Airtable's attachment links expire after a few hours, so the website keeps its own copy (`residency-photo.mjs`, Netlify Blobs `img/`) and serves it through Netlify's image service, which shrinks it and turns it into WebP. Only photos of Live rows are served.
- If Airtable can't be reached, or the table comes back empty, the website keeps the last copy. Before the first copy exists, the list in `site/tickets-config.js` is used.

## Space offers (Host a studio)

- `site/host.html` lets people offer a studio or space for a Studio Experiment: name, description, how many people it can host, where it is (a pasted Google Maps link, plus the address), facilities (tick boxes) and equipment, photos of the space (2–10, required) and a contact person with email and phone. The same space questions appear on the residency proposal when the host has a space.
- It lands in the Airtable table **Space offers** with Status *New* (then *Talking*, *Accepted* or *Not this year*). Offers made from host.html have an SPC-… Offer ID; spaces that came with a residency proposal have the proposal's APP-… ID, contact role *Studio Experiment host*, and the proposal in **Residency application**. **Map link** is the link they pasted; **Map pin** and **Latitude/Longitude** are filled in when the link has the coordinates in it (long Google Maps links do; short maps.app.goo.gl links don’t, so open those to see the place). Nothing in this table is shown on the website.
- The space questions (`SPACE`), the tick-box list (`FACILITIES`) are in `site/forms-config.js`. A new tick box must also be added as a choice in the Airtable **Facilities** field, with exactly the same wording.

## The forms

- All seven forms run on one engine: `site/apply.html` (Studio Experiment proposals), `site/host.html` (Host a studio), `site/nominate.html` (Maker Awards), `site/speak.html`, `site/volunteer.html`, `site/partner.html`, `site/market.html` (Maker Market stalls). Each lands in its own Airtable table with Status *New*: **Residency applications**, **Space offers**, **Award nominations**, **Speaker applications**, **Volunteers**, **Partner enquiries**, **Maker Market applications**. The person gets a thank-you email with a reference (APP-, SPC-, NOM-, SPK-, VOL-, PAR-, MKT-…). Nothing from these is shown on the website, except award nominations the team ticks **Show on website** (see Maker Awards below).
- The questions live in one file, `site/forms-config.js`. The pages draw themselves from it (`site/form-kit.js`), and the server (`submit-form.mjs`) checks the answers with the same rules. Rewording a question there is safe. A new question also needs a column in its Airtable table and a line in `FORM_TABLES` (`netlify/lib/airtable.mjs`); the checks (`npm test`) fail if one is missing. A choice must be spelled exactly as the option in Airtable, unless `values` in `FORM_TABLES` translates it.
- A follow-up can be one question or a whole part of the form (`show`); answers to questions that stay hidden are dropped.
- Closing dates: `closes` on each form in `forms-config.js`, the last day it takes answers (India time): Studio Experiment proposals 3 Jan 2027; Host a studio 24 Dec 2026; speaker proposals 3 Jan 2027; award nominations, volunteers and Maker Market stalls 11 Jan (a week before the festival starts on 18 Jan); partner enquiries 24 Jan (through the festival). After that the page says it has closed and the server refuses new answers and changes.
- **Seeing and changing answers.** Anyone who sent a form can log in on My pass (`pass.html#forms`) with the email they gave, the same way as pass holders (a 6-digit code by email). They see each form they sent and can change it until that form closes (SEE + CHANGE opens the form filled in; the email can't be changed; photos already sent stay, more can be added up to the limit; to remove a photo they write to us). The same Airtable row is updated: Status and Received stay as they were, and **Edited** shows when it was last changed. A proposal that adds a space during a change gets a new **Space offers** row. A proposal that changes to no longer offering its space keeps its **Space offers** row, but its Status becomes *Withdrawn by host* and the admins get an email, so nobody plans anything there; offering it again puts it back to *New*.
- **Once the team takes it forward, it can't be changed any more** (the person can still see it, and is told to write to us): a proposal linked from a row in **Live residencies**, a space that is a Live residency's **Studio** (and the proposal it came with), a speaker application linked from **Live speakers**, a nomination ticked **Show on website**, and a stall set to *Approved* (or *Paid*). This is read fresh from Airtable each time, so it applies the moment the link is made; untick or unlink it and changes are allowed again. If Airtable can't be reached, nothing is saved. The thank-you email tells them how. Only forms sent from now on are listed (the list is kept per email in Netlify Blobs, `subs/`).
- Photos go through `apply-photo.mjs`, shrunk to WebP in the browser first (`site/photo-shrink.js`): host photo and 4–10 workshop photos (proposals), 2–10 of the space (studio offers, and proposals with a space), 1–8 of the project (nominations), the speaker's photo, a stall's logo (optional) and 3–10 product photos.
- There is no map on the forms: people paste a Google Maps link, and the website checks it is one.

- **Speakers** may give an organisation (optional); it shows under their name on the website. It's **Organisation** in Speaker applications, looked up into Live speakers; typing one into Live speakers' own **Organisation** overrides it.
- **Nominations: one card per maker** (name, email, phone), with "+ Add another maker". Someone else's project: maker 1 is the lead maker (we contact them; their role pass); your own project: you are maker 1 and are only asked for anyone who made it with you. In Airtable, **Maker(s)** gets the names only (it is shown on the Awards page) and **Maker contacts** gets everyone's details, one per line, for the team.

## Maker Market stalls (market.html → stall.html)

- People apply on `site/market.html`: contact person, stall name, whether it's a registered business (then its registered name and GSTIN), links, logo, kind of stall, what they sell, price range, product photos, and **Days** (both, or Sat or Sun). Nothing is paid with the form. The fee is `stall.perDay` in `site/tickets-config.js` (₹1,500 a day; ₹3,000 for both days).
- **To approve a stall**, set its **Status** in **Maker Market applications** to *Approved*. Within 30 minutes (`netlify/functions/stalls.mjs`) the contact person gets an email with a pay link (`stall.html`, signed with `MBC_SECRET`, so only they have it), and the row gets **Fee** and **Pay link sent**. Change **Days** before approving if needed: the fee is worked out again from Days when they press Pay. Once approved, they can't change their answers.
- **Once they pay** (Razorpay, on the website), the row turns *Paid* with **Paid at**, **Payment ID** and **Amount paid**, a *Live* row is added to **Festival line-up** (Type Stall, with the stall's name, kind, days, what they sell, links, logo and photos; linked in **Line-up**), and they get a receipt. Edit that line-up row like any other (or set it to *Hidden*). The website reads the line-up row, so to change a stall's logo later, change it in **Photo** there, not in **Maker Market applications**: the first picture is the one shown, and if its file name has the word "logo" it's shown whole on white instead of filling the frame. Payments are confirmed by the page, by Razorpay's webhook, or by the 10-minute job, whichever comes first, and only once. If someone pays twice, the admins get an email to refund the second payment in Razorpay.
- Other statuses (*New*, *Talking*, *Not this year*, *Withdrawn*) do nothing on their own: write to the person yourself.
- How it works: `netlify/lib/stalls.mjs`; the pay page's server is `netlify/functions/stall-pay.mjs`; checks in `netlify/test/market.test.mjs`.

## Maker Awards (awards.html)

- `site/awards.html` describes the awards and the five categories, and shows the nominees as cards, filterable by category; tapping one shows the project. The categories, and the short text about each, are `AWARDS` in `site/forms-config.js`; the nomination form asks for one. A changed or new category must also be a choice in the Airtable **Category** field of **Award nominations**, spelled the same. What the winners get is written in `site/awards.html` and in the Maker Awards section of `site/index.html`: change both together.
- A nomination appears on the page only when the team ticks **Show on website**. The page shows the project, makers, category, stage, open-source answer, description, problem, impact, photos and the project link; the source link only if the project is open (Yes or Partly). Never the nominator's name, email or phone, and any email address or phone number typed into the answers is removed. Copied like the speakers (`netlify/lib/showcase.mjs`, every 10 minutes and when the page loads and the copy is more than 15 minutes old).

## The Festival line-up (festival.html)

- `site/festival.html` shows the headline artists (filter by day; a both-days act shows under each day) and the stalls (filter by kind) for 23–24 Jan, each opening to its details. It comes from the Airtable table **Festival line-up**: one row per stall or act. **Type** (*Stall* or *Headliner*), **Status** (*Draft* / *Live* / *Hidden*: only Live rows show), **Category** (kind of stall), **Genre** (acts), **Day**, **Time**, **Order** (lowest first), **Tagline**, **About**, **Photo**, **Links** (one per line; only https). **Contact email**, **Contact phone** and **Team notes** never reach the website. **No.** is automatic.
- The kinds of stall on the page (`KINDS` in `festival.html`) must match the Category choices in Airtable.
- Copied the same way (`showcase.mjs`); photos through `residency-photo.mjs`.

## One Studio Experiment or two

- Each resident is booked with two Studio Experiments (a morning and an afternoon one) or just one, with the other half of each day free. Prices: `resident.beforeGst` (two) and `resident.one.beforeGst` (one) in `site/tickets-config.js`, before GST.
- The order and the pass keep `studios: 1` or `2`; anything booked before this has none and counts as two. The invoice line for one reads "Resident pass · one Studio Experiment".
- A one-studio pass counts as one Resident pass and takes one studio seat. In Airtable, Residents → Pass type says which it is (filled in by the website), and only one of Morning residency / Afternoon residency is filled. To move someone to the other half of the day, clear one column and fill the other; filling both sends the admins a note and changes nothing.
- `tickets.html?studios=1` opens the ticket page with one chosen.

## Residencies picked later (early bird)

- Until early bird ends, a resident can be booked with "Decide later" instead of a Studio Experiment. In Airtable, Residents → Residency is then empty.
- On My pass, the resident (or the person who booked) picks one, checks it on a second screen, and locks it in. A locked-in residency can't be changed on the website.
- "Decide later" is offered until early bird ends (**31 Dec**). Deadline to pick: **4 Jan** (`residency.softBy` and `residency.pickBy`, the same day, so no grace period). Reminder emails go out on 28 Dec and 3 Jan. On 5 Jan the admins get a list of who still needs one.
- **The team assigns or changes a residency in Airtable** (Residents → Residency, a link to Live residencies). Within 10 minutes the website updates the pass (so the scanner knows the studio), moves the seat, and emails the resident that their residency was updated. This works for locked-in picks too.
- A studio that's full can't be picked on the website; the team can still assign someone to it in Airtable (the admins get a note that it's over its limit).

Policy pages for Razorpay's review: `site/terms.html`, `refunds.html`, `delivery.html`, `privacy.html`, `contact.html` (shared styles in `site/legal.css`). They carry the organiser's legal name, address and GSTIN. Anything wrapped in `<mark class="tbc">` shows with an orange dashed box and "TBC" (none left now).

Ticket emails are Airtable automations in the same base (order confirmation + GST invoice to the buyer, a pass to each resident and day-pass holder). The organiser details on the invoice come from the "Seller details" formula field in Orders. Invoice numbers (MBC/26-27/0001…) come from an Autonumber field: after deleting the test rows before going live, change that field to Number and back to Autonumber so real invoices start at 0001.

In Airtable you can rename columns and add new ones freely. Don't delete or change the type of the existing columns: the website writes to them.

## Live speakers

- The table **Live speakers** feeds `site/speakers.html` and the homepage. Add a row (or link one from **Speaker applications** in **Application**: their name, bio, photo, links and topic fill anything left empty) and set **Status** to *Live*. *Draft* and *Hidden* rows stay off the website.
- **Order** sets the order on the page (lowest first). **Day** and **Time** show when the talk is; leave them empty while they're not decided.
- Copied the same way as Live residencies (`netlify/lib/speakers.mjs`, every 10 minutes and when a page loads and the copy is more than 15 minutes old). Photos go through `residency-photo.mjs`. No email or phone ever reaches the website.

## Ask MBC (the chat button)

- Every public page has an **ASK MBC** button at the bottom right (`site/chat.js`). Questions go to `netlify/functions/chat.mjs`, which asks Claude to answer from the website itself: the public pages (read from the live site, so a page change shows up within 15 minutes), the prices in `site/tickets-config.js`, the forms in `site/forms-config.js`, and the live Studio Experiments with seats left. What Claude is told is in `netlify/lib/chat.mjs`.
- It can't see orders, passes, form answers or anyone's details, and can't change anything: it sends people to My pass or info@makersasylum.com. Nothing typed into the chat is stored; it stays in the visitor's browser tab.
- Cost: each question uses Anthropic credits (the website part is cached, so repeat questions cost less). Limits: 40 questions per visitor per hour and 300 for the whole site per hour (`netlify/lib/limit.mjs`); a burst can slip a few past. **The only hard cap is a monthly spend limit set in the Anthropic Console** (Settings → Limits): set one.
- Netlify's function log shows one line per answer with the tokens used (`chat claude-opus-5-5 in=… cached=… out=…`), never the question.
- To turn the chat off, remove `ANTHROPIC_API_KEY` in Netlify (the button stays and says it's unavailable).

## Page not found

- `site/404.html` is shown by Netlify for any address that doesn't exist. Its links start with `/` so they work from any depth.

## The programme (agenda)

- One file, `site/programme.js`, holds the agenda (from Richa's Festival Agenda) and the daily rhythm. Change a time there and every page follows: the Programme page, My pass and the team scanner. "What a day looks like" on the homepage is a short copy: change it too (`npm test` compares the times).
- Who sees what: the public page shows 18–24 Jan. My pass shows a resident (or child) 17–24 Jan, the Sunday welcome evening and the community breakfasts and lunches (meet-ups, buy your own) included; a Festival day-pass holder sees only 23–24 Jan, without the residents-only mornings. Before their first day My pass shows a countdown and each day in one line (tap for times); during the festival, today in full with what's on now and next. The team scanner has every day, 17–25 Jan, with venues and the scanner checkpoints open that day.
- Venues are still being confirmed, so only the team sees them (`VENUES_FOR` in `programme.js`; add `'resident'` when they're final).
- To try the festival views early, add `?today=2027-01-19&now=10:15` to the address of any of these pages.

## Plan

- Hosting on Netlify, deployed from this repo.
- Forms post to Airtable through a server-side Netlify Function. Airtable tokens live only in Netlify's environment settings, never in this repo.
- Free, open-source analytics only.

## Licence

Code is released under the [Apache License 2.0](LICENSE). Everyone taking part is asked to follow the [Code of conduct](CODE_OF_CONDUCT.md).

## Status

This is a design draft. Names, venues, leads and speakers are placeholders.
