# DOUBLE LAGOON SUPPLIERS

**Live links:** https://double-lagoon-suppliers.web.app (public website) and https://double-lagoon-suppliers.web.app/admin/ (management system, login required)

Built for the **ILMUCODE Jom Bina Hackathon 2026**. The interface is in Bahasa Melayu, because that is the language the owners and staff use.

## Who it is for

The owner and manager of **DOUBLE LAGOON SUPPLIERS**, a family-run grouper and barramundi (siakap) farm in Kampung Gong Batu, Setiu, Terengganu, operating since 2002. The father (owner) and his son (manager) currently record stock, orders and invoices by hand. This system replaces those records with one tidy place, and gives the farm a public website where customers can send enquiries.

## The problem

The farm has 60 cages (C01 to C60), several species and sizes of fish, customers on different prices, and five delivery vehicles. The main difficulties are:

- stock is hard to track because fish move between cages when they are graded, harvested or die;
- fish that die in transit must be deducted from the invoice, and doing this by hand invites mistakes;
- each customer's price changes over time and must be locked on the day an order is confirmed;
- customer debts, purchases and expenses are hard to see in one view.

## Features

| Area | What it does |
|---|---|
| **Dashboard** | This month's sales, estimated profit, customer debts, cage and stock status, dead fish, recent activity |
| **Cages & Stock** | Grid of 60 cages, fish batches, add, reduce or adjust stock, close a batch. One cage holds one species and one size |
| **Grading** | Move some or all fish to a new size, with full history |
| **Customers** | Customers and per-species, per-size prices with effective dates and price history |
| **Orders** | Create, edit, confirm (price locked) and cancel. Editing is limited by order status |
| **Harvest** | Record harvests from a cage; stock reduces automatically |
| **Deliveries** | Vehicle, driver, loaded weight and dead fish. Generates the invoice |
| **Invoices & Payments** | Numbered invoices (`DLS-2026-0001`), partial or full payments, printable paper-style invoice |
| **Expenses** | Purchases and supplier debts, expenses, driver pay per trip |
| **Reports** | Sales, outstanding debts, costs and estimated profit. Print or save as PDF, download CSV (opens in Excel) |
| **Enquiries** | Enquiries from the public form, with phone and WhatsApp links |
| **Settings** (ADMIN only) | Species, sizes, vehicles, workers and expense categories |
| **Public website** | Fish list, gallery, farm information and an enquiry form. No fixed prices are shown |

Roles: **ADMIN** (owner) and **MANAGEMENT** (manager). Only ADMIN can change Settings.

## Design decisions

- **Money and weight are whole numbers** (sen and grams), never decimals. An invoice line is `(loaded weight − dead fish) × price per kg`, and invoice lines always add up exactly.
- **Prices are locked** when an order is confirmed. Later price changes do not affect existing orders.
- **Invoices cannot be changed** once generated. Only payment status and the amount paid can be updated. This is enforced in `firestore.rules`.
- **Operations that touch several records** (harvest, grading, payments, order confirmation) run in a single Firestore transaction, so stock and records cannot drift apart if something fails.
- **Records are not deleted.** Settings items are deactivated, and payments, stock movements and audit logs are append-only.
- **Audit log** for every important change, with the user's name and the time.
- **No server of our own and no Cloud Functions.** Plain HTML and JavaScript (ES modules) with Firebase Auth, Firestore and Hosting on the free plan. Mobile first.
- Calculation logic is kept separate from the Firebase code so it can be unit tested.

## Tests

```
npm test
```

88 unit tests (Node `--test`) cover invoice calculation, stock, prices, orders, harvest, deliveries and invoices, grading, costs, reports and the printed invoice. No external packages are needed.

These tests cover logic only. Screens and the interaction with live Firebase were tested by hand.

## Structure

```
public/                 Public website (index.html, css, js, img)
public/admin/           Management system
public/admin/js/        Logic (money, stock, orders, delivery, ...) and Firebase operations (*ops.js)
public/admin/js/pages/  One page per menu item
firestore.rules         Firestore security rules
tests/                  Unit tests
```

## Known limitations

We would rather be clear about what is not there:

- The Excel export is a CSV file, not `.xlsx`. PDF output uses the browser's print function.
- User accounts are created in the Firebase Console. There is no user management screen yet.
- There is no screen for reading the audit log. It is stored in the database.
- There is no stock transfer between cages without a size change, and no "unusual weight" warning on deliveries (the threshold must be decided by the owner first).
- There are no automatic backups (this needs a paid Firebase plan).
- Estimated profit is only an estimate: it counts the records that were entered, and treats purchases as an immediate cost.
- Tests run on the logic. Edge cases against live Firebase may not all have been found yet.

## Running it yourself

You need your own Firebase project (Hosting, Firestore and email/password Authentication).

1. `npm i -g firebase-tools`, then `firebase login`.
2. Create a Firebase project and a web app, and paste its configuration into `public/admin/js/firebase.js`. The web configuration is safe to make public; access is controlled by `firestore.rules`.
3. In Authentication, add the owner and manager accounts.
4. In Firestore, create a document `users/<account UID>` with `fullName`, `email`, `role` (`ADMIN` or `MANAGEMENT`) and `isActive: true`. This step is manual because there is no admin yet to write the first record.
5. `firebase deploy`.
6. Create the base data in Settings (species, sizes, vehicles, workers, expense categories). The list of cages C01 to C60 and example data are in `public/admin/js/seed.js`, but the seed button was removed after its single use, so a new project needs its cages created in Firestore.
7. Before deploying, change the invoice header details in `public/admin/js/billconfig.js`.

## Demo access

This repository contains no usernames or passwords. The management system holds real business data, so access is given only through the demo video, and a trial account is shared privately only if the organisers ask for one.

## Images and licence

The farm and fish photographs in `public/img/` belong to DOUBLE LAGOON SUPPLIERS and are shared for judging this competition only. The fish drawings (siakap merah, siakap putih, kerapu bunga and kerapu hybrid) are illustrations for reference. The source code may be read and evaluated, but copyright in the images and the brand remains with their owner.