# Pathology lab software (multi-lab SaaS): design

Date: 17 November 2026. Owner: Hemant (TechGuru).

**Product name: Lab Sarthi.**
- **Main website:** https://labsarthi.in
- **App:** https://app.labsarthi.in
- Both run on the same server.
- The footer of the login and app screens says "Powered by Tech Guru IT Solutions".
- **Staging:** lab.tgis.in (Claude's proposal).

## 1. Intent and why
We're building modern cloud software for Indian pathology labs and selling it to many labs. Each lab signs in to its own account and gets its own letterhead, tests, rates, staff and data. The first customer is **Doctor Path Lab**, Radhakund Road, Ral, Mathura (Regd No. A-252, Mob. 8909084766, Dr. Vedant Vakhsh, M.B.B.S. (Pat) M.D. (Bio)). They use another lab software today and must be able to move over to ours.

The feature reference is drlably.com. See `docs/reference-drlably-notes.md`. We match its workflow and features, but never copy its name, text, branding or visual look.

## 2. Goals
- A lab can go from patient arrival to a signed report on its own letterhead, sent on WhatsApp, in one smooth flow that works on phone, tablet and desktop.
- **Pricing is wallet only** (Hemant's decision). Each lab has a prepaid wallet and is charged **per test**. Reports are unlimited and the balance never expires. Every lab gets every feature; there are no plan tiers.
- TechGuru, as the platform owner, has a super-admin area to create labs, set each lab's per-test rate, add wallet top-ups and see usage.
- Doctor Path Lab can import its old patients, tests with rates, and referring doctors from Excel/CSV.

## 3. Non-goals for release 1 (planned later)
- Analyser machine interfacing (HL7/ASTM).
- ABHA/NDHM linking.
- AI draft interpretation.
- Online wallet top-up through a payment gateway (Razorpay). Release 1 top-ups are entered by the super admin.
- Twilio, SMS, webhooks, and sending reports by email. Login codes and invites do use email in release 1.
- Patient app and patient-portal login. Patients reach their report through a secure link or QR instead.
- Multi-language reports and a Hindi interface.
- Expenses and profit-and-loss analytics.

## 4. Anti-goals (failure even if it "works")
- Any lab can ever see or change another lab's data.
- A report can change after the pathologist approves it without an audit trail and a new version number.
- A test is billed without the wallet being charged, or charged twice.
- Customer-facing pages, reports or messages mention internal system names (Next.js, AiSensy and so on). The lab's own AiSensy settings screen is the one exception.
- The UI breaks on any screen size in Hemant's QA matrix.

## 5. Constraints and house rules (from Hemant's global rules, apply everywhere)
- **Dropdowns:** every dropdown has a live search box.
- **Row actions:** they go in one "Actions" dropdown with live search, never as separate buttons.
- **Links:** every link in customer and patient areas opens in a new tab (`target="_blank" rel="noopener"`).
- **Edit panels:** every edit panel with Save also has a Cancel that restores the saved values.
- **Phones:** Indian mobiles only (10 digits starting 6–9), stored as `+91 XXXXXXXXXX`, and validated both in the field and on the server.
- **Record pickers** (patient, doctor, test, staff):
  - search name, email and phone together;
  - each option shows the name with phone, email and linked details;
  - a "+ Add new …" option is always present and opens an inline popup, and the new record is selected on save.
- **Responsive QA before go-live:** the full device, zoom and browser matrix plus dark mode, with no horizontal scroll, no overlap and touch targets of at least 44 px. Run it as a Playwright script with 1 worker.
- **Codex Mode:** Codex writes all repo code, and Claude reviews, tests, deploys and verifies.

## 6. Approaches considered
| | Approach | Trade-off |
|---|---|---|
| **A (picked by Hemant)** | Next.js (App Router, TypeScript) and PostgreSQL in one container | One codebase for the lab app, the public pages and the API. HTML-to-PDF makes letterhead reports easy. Postgres row-level security keeps each lab's data separate. |
| B | Laravel + MySQL | Proven and easy to hand over, but slower to build a fast, modern, live UI. |
| C | Separate React SPA + Node API | Two deployments and more moving parts for no gain at this size. |

## 7. Architecture (decided)
- **App:** Next.js (latest stable, App Router, TypeScript strict), server actions and route handlers, Tailwind and an accessible component kit. Dark mode is supported.
- **Database:** PostgreSQL 16.
  - Every lab-owned table has `lab_id`.
  - Row-level security policies are keyed to a per-request `app.lab_id` setting, so a missed `WHERE` still cannot leak data.
  - Money is stored in paise as integers.
- **Tenancy:** one database, with labs separated by `lab_id`. One login URL; the user's account decides the lab. A staff user belongs to exactly one lab in release 1.
- **PDF reports:** rendered from HTML with headless Chromium inside the container, A4 portrait.
- **Files** (letterhead images, logos, signatures, generated PDFs): local disk volume in release 1, behind an interface so S3-compatible storage can be added later.
- **Hosting (Hemant, 17 Nov 2026):** server 109.199.111.99, SSH port 51144 (`truestock` in `E:\Tools\.ssh\config`).
  - **The server:**
    - AlmaLinux 9.8, cPanel/WHM, Apache.
    - 6 cores, 23 GB RAM (about 8 GB available), 61 GB disk free.
    - It already runs podman containers (postiz, temporal) behind Apache on 127.0.0.1 ports.
  - **Plan:**
    - A cPanel account for labsarthi.in.
    - The main website on labsarthi.in.
    - app.labsarthi.in proxied by Apache to the Lab Sarthi podman container on a free 127.0.0.1 port.
    - Its own Postgres 16 container, not shared with postiz or temporal.
    - SSL by cPanel AutoSSL.
    - Container memory capped at about 1.5 GB for the app and 1 GB for Postgres, so the shared server stays healthy.
  - **DNS:** labsarthi.in is registered but has no nameservers or records yet. Point it at this WHM server's DNS (or add A records for `@`, `www` and `app` → 109.199.111.99).
  - **Backups:** nightly `pg_dump` with 14 days kept on the server, plus a copy pulled off-server.
- **Time zone:** Asia/Kolkata. Currency: INR (₹).

## 8. Roles

### 8a. Platform roles (same model as TrueStock, Hemant 17 Nov 2026)
- **Super Admin:** full control:
  - labs (tenants), resellers and platform users;
  - rates, wallets, top-ups and tax invoices;
  - SSO and SMTP settings;
  - approving delete requests.
- **Admin (TechGuru staff):** creates and edits labs and resellers. A delete needs Super Admin approval.
- **Reseller:**
  - sees and manages only its own labs (`labs.reseller_id`);
  - can create labs itself, or the Super Admin assigns labs to it;
  - deleting a lab needs Super Admin approval.
- **Lab (tenant) = the B2B customer that buys Lab Sarthi.** See the open question on B2B in §16.

### 8b. Lab roles
- **Super admin (TechGuru):** creates, suspends and edits labs, sets the per-test rate, adds wallet credits or debits with a reason, sees each lab's usage and balance, and can impersonate a lab for support (logged).
- **Lab owner/admin:** everything inside their own lab, including staff and permissions.
- **Reception, Technician, Pathologist:** default permission sets. The lab admin can toggle each permission per role, following the permission list in the reference notes.

## 9. Lab-side features (release 1)
1. **Dashboard:**
   - today's counts (registered, pending collection, pending entry, pending review, ready, delivered);
   - work waiting;
   - recent cases;
   - wallet balance with a low-balance warning;
   - a setup checklist (lab info, letterhead, signatures, tests and rates, first patient).
2. **Patient registration and billing:**
   - Phone first, which finds a returning patient.
   - Salutation, gender, name, age (Y/M/D) or DOB, address and referred-by doctor (picker).
   - Pick tests, panels or packages (picker).
   - Discount (₹ or %) and payment modes: cash, UPI, card, or partial with the due amount.
   - Save creates the invoice and receipt (A4 or thermal 80 mm), with a printable sample barcode label for each sample type.
   - Tests can be added to an existing bill; patient details can be edited, with an audit entry.
   - Bills can be cancelled with a reason, which refunds the wallet charge.
3. **Sample collection:** an oldest-first queue. Mark samples collected with time and collector. Barcode labels use the accession number. A home-collection flag and address can be set.
4. **Result entry:**
   - per-case screens with parameters, units and reference ranges chosen by age and gender;
   - calculated parameters by formula (for example LDL and A/G ratio);
   - automatic H/L flags, critical-value highlight, and free-text or rich-text results for descriptive tests;
   - culture and sensitivity (organism plus an antibiotic S/I/R table);
   - default and last-used values;
   - the technician submits for review.
5. **Pathologist review:** approve, reject with a note, or request a revision. Approval stamps the pathologist's signature and locks the report. Any later change creates a new report version with an audit entry, and "Amended" shows on the PDF.
6. **Reports:**
   - print or download the PDF;
   - share by WhatsApp in two ways: (a) a click-to-chat link with a secure report link, which always works, and (b) automatic document sending through the lab's own AiSensy account, configured in Integrations with a test send before saving;
   - reports are reachable by a QR code and a public verify page that shows lab, patient initials, tests and a status of genuine or amended;
   - print modes: colour, greyscale, monochrome.
7. **Workflow queue:** one row per case moving through Payment pending → Sample collection → Results entry → Pathologist review → Report ready → Delivered, with priority (routine or urgent) and filters.
8. **Patients:** list, search and history of all visits and reports.
9. **Doctors and referral commission:**
   - referring doctors (name, qualification, registration no., phone, clinic, commission % or a fixed amount per test category);
   - a commission report by date range.
10. **Billing:** invoice list (paid, due, cancelled), dues collection, a day-book / collection report by payment mode, and export to Excel.
11. **Tests:**
    - a master catalogue the lab can import from (seeded, see §11), or create its own tests;
    - each test has name, code, category, sample type, container, method, price, TAT and parameters (name, unit, reference ranges by age band and gender, decimals, formula, critical limits, interpretation text);
    - categories, panels (groups of tests) and packages (a price for a bundle);
    - Excel import and export.
12. **Partner labs (outsourcing):** mark a test as sent to a partner lab, track it, and enter the result received.
13. **Settings:**
    - **Lab info:** name, 2 phones, address, email, GSTIN; NABL/ISO/licence numbers.
    - **Branding:** logo, colours.
    - **Print:** template choice (at least 3 clean designs), uploaded A4 letterhead image or a generated header from lab info, header and footer on or off, per-test or combined layout, QR, barcode, H/L colour, TAT and collection times, up to 4 signatories with signature images, footer disclaimer, watermark text, GST Bill of Supply option (SAC 999316, exempt), receipt paper size, and a preview.
    - **Workflow toggles:** skip review for tests the lab chooses, and auto-send on approval.
    - **Staff and permissions.**
    - **Activity log.**
    - **Wallet:** balance, transactions, and a request-top-up button that notifies the super admin.
14. **Data import (moving over from old software):** upload Excel or CSV for patients, tests with prices, and doctors; map columns; preview; import with a rejected-rows report.
15. **Help:** a support-ticket form that goes to the super admin inbox.

## 10. Wallet rules (decided)
- Each lab has a per-test rate set by the super admin. The default comes from a platform setting, which Hemant fills in.
- **Charge point:** when an invoice is saved, the lab is charged rate × number of billable tests. Panels and packages count their component tests, so pricing is per test as Hemant asked.
- **Refunds:** cancelling an invoice or removing a test refunds the charge. Every movement is an immutable ledger row (credit, debit, refund, adjustment) with the user and reason.
- **Empty wallet:** if the balance can't cover a new invoice, it is blocked with a clear "Recharge your wallet" message. A warning shows when the balance falls below a threshold the super admin sets per lab.
- **New labs:** a starting trial credit (amount set by the super admin) when the lab is created.

## 11. Master test catalogue (seed)
- The builder seeds a catalogue of commonly ordered Indian pathology tests, covering at least: CBC with differential, ESR, blood group, glucose (F/PP/R), HbA1c, LFT, KFT/RFT, lipid profile, thyroid profile (T3/T4/TSH), urine routine, stool routine, widal, malaria, dengue (NS1/IgG/IgM), CRP, RA, ASO, uric acid, calcium, electrolytes, vitamin D and B12, and semen analysis.
- Each test has typical units and adult reference ranges.
- **These are editable defaults.** The app shows a one-time notice that the lab's pathologist must check the ranges before use.

## 12. Public pages
- A product marketing page at the root of lab.tgis.in, with a "wallet from ₹X per test" pricing section and a sign-up enquiry form that sends the enquiry to the super admin.
- The report verify page and the secure report download page.
- (The per-lab public website and the home-collection booking inbox are planned for release 2.)

## 13. Security
- Passwords are stored with argon2/bcrypt, with login rate limiting and secure HTTP-only sessions.
- An audit log covers patient edits, results, approvals, wallet moves and settings.
- Report links use unguessable tokens.
- File uploads are checked by type and size.
- Secrets live only in server environment files, never in the repo.

## 14. Doctor Path Lab onboarding (release 1 acceptance)
1. Create their lab, enter their letterhead details and footer (disclaimer, "*Wish you Good Health", the red "Note - Home Sample collection facility is available" pill), add Dr. Vedant Vakhsh as signatory, and import their tests, rates and old patients.
2. Run one full case on live: register → bill → collect → enter → approve → PDF on their letterhead → WhatsApp link. Then check the wallet ledger.

## 10a. Wallet rules confirmed by Hemant (17 Nov 2026)
- **One ordered test = one charge.** LFT is 1 charge however many parameters it has. Panels and packages charge once for each component test. Tests priced at ₹0 are not charged. Outsourced tests are charged. Adding a test to an existing bill charges it then.
- **Refunds only before sample collection.** Cancelling a bill, or removing a test, refunds the charge only while that test's sample is not yet collected. After collection the charge stays, the cancel still works, and the ledger records "no refund: sample collected".
- **GST on top-ups:** TechGuru charges 18% GST on top of each top-up. A ₹1,000 top-up gives ₹1,000 credit and the lab pays ₹1,180. Each top-up produces a TechGuru tax invoice (SAC 998314 or as TechGuru's CA advises, CGST+SGST or IGST by the lab's state) for the super admin to download. TechGuru's GSTIN, address and state are platform settings.

## 14a. Decisions made by Claude after the builder check (Hemant can override)
- **Login: the same page as TrueStock (Hemant, 17 Nov 2026)**, rebuilt in Next.js with Lab Sarthi branding:
  - **Sign-in methods:**
    - "Email or mobile number" → "Email me a code" (a one-time code always goes to the user's registered email; a mobile number is looked up to find that email, and the masked email is shown);
    - "Sign in with password" (email or mobile + password);
    - "Continue with" Google, Microsoft and Zoho, plus "Company SSO".
  - **SSO setup:**
    - SSO only signs in an existing active user, matched by verified email, and never creates accounts.
    - Buttons appear only when the provider is set up.
    - Providers are set up by the Super Admin in a settings screen, with secrets stored encrypted.
    - Company SSO = per-lab OIDC settings that the lab admin enters.
  - **Accounts:**
    - Users are invited by email (tokenised link, 7-day expiry, where the invitee sets name, mobile and password).
    - Users have a self-edit "My profile" page.
    - The email is unique across the platform.
  - **Email is in release 1:** an SMTP server set in platform settings is needed for codes and invites.
- **Report links:**
  - Report links and QR codes use one stable path, `/r/<token>`, with a 128-bit random token.
  - The lab can revoke a link. Links don't expire, because patients open them from WhatsApp days later.
  - The verify page shows only lab name, patient initials, age/gender, test names, report date and status (genuine or amended), never results.
  - The PDF opens from the same link with no further check.
  - When the product domain is added, lab.tgis.in permanently redirects (301) to it, so printed QR codes keep working.
- **Numbering:**
  - Per lab, with a prefix and the financial year (for example `DPL/25-26/000123`).
  - Each lab can set the starting number, so it can continue from its old software.
  - The accession (sample) number is separate: date plus a daily serial per lab.
- **Correcting patient details after approval:** this creates a new report version marked "Amended" and recalculates reference ranges and flags. If a flag changes, the case goes back to the pathologist for re-approval.
- **Signatures:**
  - The approving pathologist's signature is always printed.
  - Other signatories marked "always print" (for example the technician) are printed too.
  - A lab can have several pathologist users.
- **Printers:**
  - A4 for reports.
  - A4 or 80 mm thermal for receipts.
  - Barcode labels 50×25 mm by default, with the size set per lab.
- **QA matrix:** the one in Hemant's global rules, as listed in the Codex brief.

## 15. Left to the builder
- ORM choice, folder layout, component kit, session library, PDF template code and the exact screen layouts, all within the rules above.
- Tests: unit tests for wallet ledger maths, reference-range selection, formulas and tenancy isolation (lab A cannot read lab B, including through the API); Playwright end-to-end tests for the full case flow; and the QA device matrix script.

## 15a. Reseller money flow (Claude's proposal, Hemant can override)
- **The Super Admin sets two rates per reseller:** the reseller's cost per test (what TechGuru charges the reseller) and a default selling rate for its labs.
- **Each reseller has its own wallet,** topped up by the Super Admin, with GST charged to the reseller.
- **When a reseller tops up one of its labs,** the amount moves from the reseller's wallet to the lab's wallet. The reseller bills its lab itself, outside the system.
- **Every lab test charge** debits the lab at the lab's rate. The reseller's margin per test is the lab rate minus the reseller cost.
- **The Super Admin has a reseller usage and margin report.**
- **Direct labs** (with no reseller) work exactly as in §10.

## 15b. Go-live today (Hemant, 17 Nov 2026: "we have to live this today itself")
Phase 1 goes live today on app.labsarthi.in. Everything else in this document follows in phase 2, in the following days.

**Phase 1 (today):**
- **Lab Sarthi marketing page** on labsarthi.in.
- **Login page as on TrueStock:** email code and password. The Google, Microsoft, Zoho and Company SSO buttons appear only once their settings are filled in.
- **Platform administration:** Super Admin, Admin and Reseller roles, labs, rates, and wallet top-ups with the ledger.
- **Lab setup:** lab settings, letterhead, signatories, staff and roles.
- **Tests:** the seeded test catalogue with editable rates.
- **Daily work:** patient registration and billing (wallet charge), sample collection, result entry with H/L flags, and pathologist approval.
- **Reports:** the PDF report on the lab's letterhead with QR and verify page, and the WhatsApp click-to-chat share.
- **Records:** dashboard, workflow queue, patients, doctors, billing list.

**Phase 2:**
- Excel import from the old software.
- AiSensy automatic WhatsApp sending.
- Culture and sensitivity.
- Partner labs.
- Commission reports.
- Top-up tax invoice PDF.
- Reseller margin report.
- Panels and packages.
- Formula parameters.
- Amended-report versioning.
- The full QA device matrix. A smaller phone/tablet/desktop pass is run today.

## 16. Open items Hemant still owes (do not block the build)
- The per-test wallet rate and trial credit amount, which are settings and can be filled in at go-live.
- The name of Doctor Path Lab's current software and an export file for the import.
- Doctor Path Lab's letterhead details, logo, signature image and test rates.
- The final product domain.
- TechGuru's GSTIN, address and state for the top-up tax invoices.
