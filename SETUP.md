# Miel: sourdough ordering site (mielhamptons.com)

Everything here is free. Stripe runs in **test mode** only (the backend refuses live keys), so no money moves. The card / Apple Pay form is Stripe's embedded Payment Element, shown inside your own order page.

```
(repo root)           → adrimayy/miel on GitHub Pages, served at https://mielhamptons.com
  index.html          homepage with every bread (Instagram bio link)
  product.html        one bread; ?bread=<id> (Instagram story/highlight links)
  order.html          checkout (every bread in the order)
  menu.json           published by the backend; don't edit by hand
  CNAME               tells GitHub Pages the domain
  success.html        after payment
  account.html        optional sign-in: Google or email + password (Firebase Auth)
  admin.html          orders, requests, menu, prices, delivery times, discount codes, settings
  js/app.js           Firebase Auth + backend calls
  js/config.js        ← you fill this in
apps-script/          → pasted into Apps Script (not uploaded to GitHub)
mac-relay/relay.sh    optional iMessage sender
```

## 1. Google Sheet + Apps Script (database and backend)
1. Create a Google Sheet called **Sourdough (test)**.
2. **Extensions → Apps Script**. Delete what's there and paste in `apps-script/Code.gs`.
3. **Project Settings → check "Show appsscript.json"**, then replace that file with `apps-script/appsscript.json`.
4. Choose `setup` in the function menu, click **Run**, and approve the permissions. This creates the tabs, two sample breads, a week of sample delivery times, the code `TEST10`, and a 10-minute cleanup trigger.

## 2. Firebase Auth (free Spark plan, no card)
1. console.firebase.google.com → **Add project** (Analytics not needed).
2. **Build → Authentication → Get started.** Under Sign-in method, turn on **Google** and **Email/Password**, and inside Email/Password also turn on **Email link (passwordless sign-in)**.
3. **Authentication → Settings → Authorized domains → Add** `mielhamptons.com` and `www.mielhamptons.com`.
4. **Project settings → Your apps → Web (</>)**. Register the app and copy `apiKey`, `authDomain`, `projectId` and `appId` into `js/config.js`.

## 3. Stripe (test mode)
1. Create a free Stripe account. Test mode works without business verification.
2. **Developers → API keys**: you'll need the **secret** key (`sk_test_...`) and the **publishable** key (`pk_test_...`).
3. **Settings → Payment methods → Payment method domains → Add a new domain**: `mielhamptons.com` (and `www.mielhamptons.com`). This lets Apple Pay and Google Pay appear in the form on your site.
4. Apple Pay is on by default under **Settings → Payment methods**. Leave it on.

## 4. Script properties
In Apps Script: **Project Settings → Script properties → Add**:

| Property | Value |
|---|---|
| `STRIPE_SECRET_KEY` | your `sk_test_...` key |
| `STRIPE_PUBLISHABLE_KEY` | your `pk_test_...` key |
| `FIREBASE_API_KEY` | the same `apiKey` as in `js/config.js` |
| `ADMIN_EMAILS` | your Google email (comma-separate several) |
| `GITHUB_TOKEN` | a fine-grained GitHub token (see below) so the backend can publish `menu.json` |
| `SPREADSHEET_ID` | only if the script wasn't opened from the Sheet's Extensions menu: the ID in the Sheet's URL |
| `RELAY_SECRET` | optional: any long random string, for the Mac relay |
| `RESEND_API_KEY` | optional: sends customer emails from hello@mielhamptons.com (see below) |

The secret key lives only here, never in the website files. The publishable key is meant to be public; the backend hands it to the order page.

### Why a GitHub token: instant page loads
Every Apps Script request takes 1–3 seconds, so the pages never wait on it for the menu. Instead the backend
publishes `menu.json` (breads, prices, ZIPs, open delivery times; never discount codes) to the site repo
whenever any of that changes, checked once a minute. GitHub Pages serves it as fast as any other file. Apps Script
is only called for discount codes, sign-in details and placing the order.

Make the token at github.com/settings/personal-access-tokens/new: Repository access **Only select repositories →
miel**, Repository permissions **Contents: Read and write**. Without the token the site still works,
just slowly (it asks the backend instead).

## 5. Deploy the backend
1. **Deploy → New deployment → Web app.** Set Execute as **Me** and Who has access **Anyone**.
2. Copy the `/exec` URL into `API_URL` in `js/config.js`.
3. After any later code change: **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The URL stays the same.

## 6. Publish the pages
Push to `adrimayy/miel` (branch `main`). GitHub Pages serves it at `https://mielhamptons.com`.

DNS for mielhamptons.com (at the registrar): four **A** records on the bare domain (`@`) to `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, and a **CNAME** for `www` to `adrimayy.github.io`. Then in the repo's **Settings → Pages**, turn on **Enforce HTTPS** once it's offered.

## 7. Test it
- Card: `4242 4242 4242 4242`, any future date, any CVC, any ZIP. Declined card: `4000 0000 0000 0002`.
- Apple Pay: open the order page in Safari on your iPhone with a card in Wallet. Test mode never charges it.
- Use an allowed ZIP such as `11937`.
- Admin: sign in on `account.html` with Google using your `ADMIN_EMAILS` address. An **Admin** link appears.
- Instagram links: bio → `https://mielhamptons.com`; story or highlight → `https://mielhamptons.com/product.html?bread=country-loaf`. The ID is shown on the admin page.

## 8. Optional: automatic texts as iMessages (off by default)
Customers get emails by default, and the night-before list gives you a ready-made reminder text for each customer. To send texts automatically instead, set `auto_texts` to TRUE in Settings; paid orders then add a row to the **TextQueue** tab. To send these from your Mac, put the `/exec` URL and `RELAY_SECRET` into `mac-relay/relay.sh`, then run `while true; do bash relay.sh; sleep 60; done` in Terminal and allow it to control Messages. Texts come from your own number, and only while the Mac is awake.

## How it behaves
- **You get an email for every paid order** (to everyone in `ADMIN_EMAILS`), with the buyer's address, phone and notes.
- **Every evening at `nightly_hour`** (Settings tab, default 18 = 6pm): each buyer delivering tomorrow gets a reminder text
  (through the Mac relay) and email asking them to reply if they won't be home, and you get "Tomorrow: N deliveries"
  with the bake list and the orders grouped by delivery window. Run `nightlyNow` in the editor to send it right away.
  Orders placed after that hour for the next day aren't in that night's list (you'll have their order emails).
- **Prices are set on the server.** The page shows a quote, but the backend recalculates the total from the Sheet, so nobody can edit the price in their browser.
- **"Continue to payment" holds the delivery time for about 30 minutes** and locks the order details while the payment form shows. "Edit order" frees it right away; if the buyer just leaves, the cleanup trigger frees it after 30 minutes. If they paid but closed the tab before the success page, the trigger still marks the order paid and sends the email.
- **The confirmation email** goes from your Gmail through `MailApp`, which allows about 100 recipients a day.
- **Cancel vs Refund (admin).** Cancel frees the time slot but doesn't return money. Refund does both, through Stripe.
- **Deleting a bread** never breaks past orders, because each order stores the bread's name. Delivery times that have orders can only be turned off, not deleted.
- **What's stored where.** Passwords are held by Firebase, never in the Sheet. Card numbers are held by Stripe. The Sheet holds names, phones, emails, addresses and orders. Keep it private: only the script, running as you, can read it.
- **Known limit.** Anyone can hold slots with fake orders for 30 minutes at a time. That's fine for a demo. A real launch would need rate limiting or a CAPTCHA.

## Customer emails from hello@mielhamptons.com (Resend, free)
1. Sign up at resend.com (free: 3,000 emails a month, 100 a day).
2. **Domains → Add domain** → `mielhamptons.com`. Add the DNS records it shows in WordPress.com (**Domains → mielhamptons.com → DNS records**), then click **Verify** in Resend (can take a few hours).
3. **API Keys → Create API key** (Sending access) and add it as the `RESEND_API_KEY` script property.

Order confirmations and night-before reminders then come from "Miel <hello@mielhamptons.com>"; replies go to
`reply_to` in Settings (blank = your first ADMIN_EMAILS address). Without the key, or if Resend ever fails, they
come from the Google account running the script instead, so nothing is lost. Your own alerts and bake list always
come from that Google account.

## Reaching customers (Settings tab, private)
- `ADMIN_EMAILS` script property: everyone who should get new-order alerts and the night-before list, and can use
  the admin page (comma-separated).
- `contact_phone` and `contact_name`: shown to customers on the order and confirmation pages and in their emails
  ("Questions? Text or call Lucia at …"). Leave blank to hide.
- `reply_to`: where customer replies go (blank = the first ADMIN_EMAILS address).

New-order alerts and the night-before list have Text, Call, Email and Map buttons for every order, a ready-made
"On my way" text on delivery day, and a Google Maps route per delivery window. Replying to a new-order alert
writes straight to that customer.
