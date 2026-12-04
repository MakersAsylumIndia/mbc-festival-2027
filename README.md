# Make Break Create 2027

Website for **Make Break Create 2027**, a Maker's Asylum festival in Moira, Goa (18–24 Jan 2027).

## What's here

- `site/index.html` is the homepage: one self-contained file with its styles and scripts. Open it in a browser to preview.
- Page content (numbers, the week, Studio Experiments, speakers and so on) sits in the `CONTENT` object near the bottom of the file. Later it will come from Airtable through a Netlify Function.

## Tickets and payments

- `site/tickets.html` is the ticket page; `site/tickets-config.js` holds the prices, used by both the page and the server.
- `netlify/functions/` takes payment through Razorpay. Paid orders are kept in Netlify Blobs and copied to the Airtable base **MBC Festival 2027** (tables Orders, Residents, Children, Day passes).
- Run the checks with `npm test` (no network, no real keys).

Netlify environment variables (Site configuration → Environment variables). None of these go in the repo:

| Name | What it is |
| --- | --- |
| `RAZORPAY_KEY_ID` | Razorpay key id (`rzp_test_…` for Test mode) |
| `RAZORPAY_KEY_SECRET` | Razorpay key secret |
| `RAZORPAY_WEBHOOK_SECRET` | the secret you set on the Razorpay webhook |
| `MBC_COUPONS` | coupon codes as JSON, e.g. `{"SCHOOL33":{"pct":33}}` |
| `AIRTABLE_TOKEN` | Airtable personal access token, scopes `data.records:read` + `data.records:write`, access to the MBC Festival 2027 base only |

Policy pages for Razorpay's review: `site/terms.html`, `refunds.html`, `delivery.html`, `privacy.html`, `contact.html` (shared styles in `site/legal.css`). Details still to confirm (legal name, address, GSTIN, contact email and phone) are wrapped in `<mark class="tbc">` and show with an orange dashed box and "TBC". Replace them before Razorpay reviews the site.

Ticket emails are Airtable automations in the same base (order confirmation + GST invoice to the buyer, a pass to each resident and day-pass holder). The organiser details on the invoice come from the "Seller details" formula field in Orders, and are dummy values for now.

In Airtable you can rename columns and add new ones freely. Don't delete or change the type of the existing columns: the website writes to them.

## Plan

- Hosting on Netlify, deployed from this repo.
- Forms post to Airtable through a server-side Netlify Function. Airtable tokens live only in Netlify's environment settings, never in this repo.
- Free, open-source analytics only.

## Licence

Code is released under the [Apache License 2.0](LICENSE). Everyone taking part is asked to follow the [Code of conduct](CODE_OF_CONDUCT.md).

## Status

This is a design draft. Names, venues, leads and speakers are placeholders.
