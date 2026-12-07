# Miel

Ordering, payments and delivery for a sourdough bakery in the Hamptons: **[mielhamptons.com](https://mielhamptons.com)**

![Miel](https://www.adrianorangel.org/img/og/miel.jpg)

[How I built it, in real screens →](https://www.adrianorangel.org/miel.html)

## What it does

**Customers** pick breads, choose a Tuesday delivery time and pay by card, Apple Pay or Google Pay, with no account needed. They get an email receipt and a link to change or cancel the order. Every page and email is in English and Spanish.

**The baker** sees orders on an admin page (desktop or phone), gets the bake list and delivery route by email the night before, and sends reminder texts with one tap. Menu, prices, ZIP codes, delivery times and discount codes are all edited there, with no code.

## How it works

```
Browser ──► GitHub Pages (this repo)        static pages, /bin/bash
   │            └─ menu.json                published by the backend whenever the menu changes
   ├──► Google Apps Script                  orders, discount codes, admin, nightly emails
   │        └─ Google Sheet                 the database
   ├──► Stripe Payment Element             card, Apple Pay, Google Pay, saved cards
   └──► Firebase Auth                      optional sign-in (Google or email)
Resend                                      customer emails from hello@mielhamptons.com
```

- **No server to pay for.** Pages are static; Apps Script is the backend. Because every Apps Script call takes 1–3 s, the menu is never fetched from it: the backend publishes `menu.json` to this repo, and GitHub Pages serves it instantly.
- **The secret Stripe key never touches the website.** It lives only in Apps Script's script properties.

## The hard part

Stripe's one-click checkout was texting sign-in codes to people who never asked for them. I stopped passing it phone numbers and built saved cards myself. Google Sheets also quietly rewrites phone numbers and dates, so every column is forced to plain text.

## Run it yourself

Everything is free to set up. Follow [SETUP.md](SETUP.md): a Google Sheet with Apps Script, Firebase Auth, Stripe in test mode, then GitHub Pages.
