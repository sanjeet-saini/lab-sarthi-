# Lab Sarthi Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship phase 1 of Lab Sarthi (spec §15b) live on app.labsarthi.in today: a multi-lab pathology SaaS with TrueStock-style login, platform/reseller administration, a per-test wallet, and the full case flow from registration to a letterhead PDF report with QR code and WhatsApp share.

**Architecture:**
- One Next.js app (App Router, TypeScript strict) serves both hosts:
  - `labsarthi.in` / `www` serve the marketing page;
  - `app.labsarthi.in` serves the app.
- PostgreSQL 16 with row-level security on every lab-owned table, keyed by `current_setting('app.lab_id')`.
- PDFs are rendered from HTML by Playwright Chromium inside the same container.

**Tech Stack:**
- **App:** Next.js (latest stable), React, TypeScript strict, Tailwind CSS, shadcn/ui-style accessible components.
- **Database:** Drizzle ORM with `postgres` (postgres.js); PGlite for tests.
- **Auth and mail:** `@node-rs/argon2` for passwords, `nodemailer` for email.
- **Documents:** `qrcode`, `bwip-js` (Code-128), `playwright-core` + Chromium (PDF).
- **Tests:** Vitest (unit and integration on PGlite), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-11-17-lab-saas-design.md`. Read §5, §7–§11, §10a, §13, §14a, §15a and §15b. Feature reference: `docs/reference-drlably-notes.md`. Never copy Dr.Lably's name, text or look.

## Global Constraints
- **Money:** integer paise everywhere (`bigint`). Display as `₹1,234.50` with Indian digit grouping.
- **Time zone:** Asia/Kolkata. Financial year runs 1 April – 31 March.
- **Tenancy:** every lab-owned table has `lab_id uuid not null` and an RLS policy `lab_id = current_setting('app.lab_id')::uuid`. The app connects as a non-superuser role so RLS is enforced. Platform screens use a separate `withPlatform()` path that sets `app.platform = 'on'`, and the policy allows that too.
- **Phones:** Indian mobile only: `^[6-9]\d{9}$` after stripping spaces, `+91`, `91` or a leading `0`. Store as `+91 XXXXXXXXXX`. Validate in the field and on the server.
- **Dropdowns, row actions, links and edit panels:**
  - every dropdown has a live search box;
  - row actions sit in one searchable "Actions" dropdown;
  - customer-area links use `target="_blank" rel="noopener"`;
  - every Save has a Cancel that restores the saved values.
- **Record pickers** (patient, doctor, test, staff): search name, email and phone together; each option shows name with phone, email and linked info; "+ Add new …" is always present and opens an inline modal, and the new record is selected on save.
- **Text and branding:** no internal system names in customer or patient text. Branding is "Lab Sarthi", with the footer "Powered by Tech Guru IT Solutions".
- **Wallet:** 1 ordered test = 1 charge; panels and packages are not in phase 1. Tests priced ₹0 are not charged. A refund happens only when that test's sample is not yet collected. Every movement is an immutable ledger row.
- **Report links:** `/r/<token>`, where the token is 16 random bytes in base64url. The verify page shows lab name, patient initials, age/gender, test names, date and status only.
- **Invoice number:** `<PREFIX>/<YY-YY>/<6-digit serial>`, per lab and per financial year, with a start number set per lab. Accession number: `YYMMDD-<4-digit daily serial>` per lab.
- **Security:** no secrets in the repo. `.env.example` lists `DATABASE_URL`, `APP_URL`, `MARKETING_HOSTS`, `SESSION_SECRET`, `SMTP_*`, `ENCRYPTION_KEY`.
- **Heavy jobs:** follow `E:\Codex\global\AGENTS.md`. Take the heavy lock for installs, builds and test runs; run Playwright with 1 worker.

## Review Focus
1. **The same Save clicked twice (double tap, slow network) must create one invoice and one wallet charge.** Owned by Task 5, test `register twice with same idempotencyKey → one invoice, one debit`.
2. **Babies and children: ages given in days or months must pick the right reference band.** Owned by Task 7, test `pickRange picks 0-30 day band for ageDays=10`.
3. **The financial-year boundary: a bill on 31 March is 24-25 and one on 1 April is 25-26, and the serial restarts.** Owned by Task 5, test `nextInvoiceNumber FY rollover`.
4. **A wallet balance just short of the charge must block the bill, with no negative balance even with two bills at once.** Owned by Task 4, test `concurrent charges never take balance below 0`.
5. **Hindi or other Unicode names, and long names or addresses, must render in the PDF without breaking the layout.** Owned by Task 8, test `pdf renders Devanagari name` (the text appears in the PDF text layer).

---

### Task 1: Project scaffold, database and tenancy core

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `tailwind` config, `drizzle.config.ts`, `.env.example`, `src/server/db/schema.ts`, `src/server/db/client.ts`, `src/server/db/tenant.ts`, `src/server/db/migrations/*` (including the RLS SQL), `src/lib/phone.ts`, `src/lib/money.ts`
- Test: `tests/unit/phone.test.ts`, `tests/integration/tenancy.test.ts`, `tests/helpers/pglite.ts`

**Interfaces:**
- Produces:
  - `withLab<T>(labId: string, fn: (tx: Tx) => Promise<T>): Promise<T>` (transaction plus `set_config('app.lab_id', …, true)`)
  - `withPlatform<T>(fn: (tx: Tx) => Promise<T>): Promise<T>`
  - `normalizeIndianMobile(input: string): string | null`
  - `formatINR(paise: bigint | number): string`
- **Schema tables** (all lab-owned tables carry `lab_id`):
  - **platform:** `resellers`, `labs` (`reseller_id` nullable, `per_test_rate_paise`, `low_balance_paise`, `invoice_prefix`, `invoice_start`, `status`), `users` (`platform_role` ∈ super_admin|admin|reseller|null, `lab_id` nullable, `lab_role` ∈ owner|reception|technician|pathologist|null, `email` unique, `phone`, `password_hash`, `must_change_password`), `sessions`, `login_codes`, `invitations`, `platform_settings` (singleton: SMTP, SSO providers encrypted, default rate, trial credit, TechGuru GST details), `delete_requests`;
  - **wallet:** `wallets` (owner_type lab|reseller, owner_id, `balance_paise`, `CHECK balance_paise >= 0`), `wallet_ledger` (type credit|debit|refund|adjustment|transfer, `amount_paise`, `gst_paise`, ref, reason, user_id, created_at);
  - **lab:** `lab_settings` (print options per spec §9.13), `signatories`, `role_permissions`, `audit_log`, `doctors`, `patients`, `test_categories`, `tests`, `test_parameters`, `parameter_ranges` (gender M|F|any, `age_min_days`, `age_max_days`, low, high, crit_low, crit_high, text_normal), `invoices` (number, idempotency_key unique per lab, totals, discount, paid, due, status), `invoice_items`, `payments`, `samples` (accession, sample_type, status pending|collected, collected_at/by), `results` (item × parameter value, flag), `cases` (stage enum per spec §9.7, priority), `reports` (token, approved_by, approved_at, pdf_path, revoked);
  - **counters:** `counters` (lab_id, key, value) for invoice and accession serials.

- [ ] **Step 1:** Write `tests/unit/phone.test.ts`:
  - `normalizeIndianMobile('98765 43210') === '+91 9876543210'`
  - `'+919876543210' → '+91 9876543210'`
  - `'09876543210' → '+91 9876543210'`
  - `'5876543210' → null`
  - `'98765' → null`
- [ ] **Step 2:** Write `tests/integration/tenancy.test.ts`: create labs A and B with a patient each. `withLab(A, tx => tx.select().from(patients))` returns only A's patient. Inserting with `lab_id = B` inside `withLab(A)` throws.
- [ ] **Step 3:** Run `npx vitest run`. Expect FAIL.
- [ ] **Step 4:** Implement the schema, the migrations with RLS policies plus a non-superuser `app_user` role, `tenant.ts`, `phone.ts` and `money.ts`.
- [ ] **Step 5:** Run `npx vitest run`. Expect PASS. Commit.

### Task 2: Auth with the TrueStock-style login page

**Files:**
- Create: `src/app/(auth)/login/page.tsx`, `src/app/(auth)/login/password/page.tsx`, `src/server/auth/{session.ts,password.ts,codes.ts,sso.ts,mailer.ts,rate-limit.ts}`, `src/app/auth/[provider]/{redirect,callback}/route.ts`, `src/app/invite/[token]/page.tsx`, `src/app/profile/page.tsx`
- Test: `tests/integration/auth.test.ts`

**Interfaces:**
- Produces:
  - `getSession(): Promise<{ user: User; lab?: Lab } | null>`
  - `requireLabPermission(perm: Permission): Promise<Ctx>`
  - `requirePlatform(role?: PlatformRole[]): Promise<Ctx>`
  - `requestLoginCode(emailOrMobile: string): Promise<{ maskedEmail: string } | { error: string }>`
  - `verifyLoginCode(emailOrMobile: string, code: string): Promise<boolean>`
  - `Permission`: the union of keys listed in `docs/reference-drlably-notes.md` (patients.register, samples.collect, test-results.enter, reviews.approve, reports.send, invoices.manage, doctors.manage, tests.manage, users.manage, wallet.view, …), with default sets per lab role.
- **Page layout:** dark card with the "Lab Sarthi" logo, "Sign in with an email code (email or mobile)", the field "EMAIL OR MOBILE NUMBER", the button "Email me a code", the link "Have a password? Sign in with password", the "or continue with" Google / Microsoft / Zoho buttons and "Company SSO", and the footer "Powered by Tech Guru IT Solutions".
- **Code login:** a 6-digit code valid for 10 minutes with 5 tries. It is always emailed. A mobile number is resolved to the user's email, and the masked email is shown as `he***t@t****.in`.
- **Password login:** argon2 hashes. A session is a 30-day sliding, httpOnly, secure cookie. Login is limited to 10 attempts per 15 minutes per IP and identifier.
- **SSO:** SSO buttons render only when the provider is configured in `platform_settings`. SSO signs in existing active users only, matched by verified email. Company SSO = per-lab OIDC settings (issuer, client id/secret) found by email domain.
- **Invites:** a 7-day token. Users with `must_change_password` are forced to `/profile`.

- [ ] **Step 1:** Write tests:
  - `code login: request returns maskedEmail; wrong code 5 times locks; right code creates session`
  - `mobile resolves to email`
  - `unknown user gets the same generic message (no account enumeration)`
  - `SSO never creates a user`
  - `reception lacks reviews.approve`
- [ ] **Step 2:** Run. Expect FAIL. Implement. Run. Expect PASS. Commit.

### Task 3: Platform administration (Super Admin, Admin, Reseller)

**Files:**
- Create: `src/app/admin/{page.tsx,labs/*,resellers/*,users/*,wallets/*,settings/*,delete-requests/*}`, `src/server/platform/{labs.ts,resellers.ts}`
- Test: `tests/integration/platform.test.ts`

**Interfaces:**
- Consumes: `withPlatform`, `requirePlatform`, and the Task 4 wallet functions.
- Produces:
  - `createLab(input: { name; ownerEmail; resellerId?; perTestRatePaise; trialCreditPaise }): Promise<Lab>`. This creates the lab wallet, the owner user (as an invite), default settings, and seeds the master test catalogue into the lab (Task 6 `seedLabTests(labId)`).
  - Rules: a Reseller sees only labs with its `reseller_id`. An Admin's or Reseller's delete creates a `delete_requests` row; only the Super Admin approves.
- **Settings screens:**
  - SMTP;
  - SSO providers (Google, Microsoft, Zoho; secrets encrypted with `ENCRYPTION_KEY`);
  - the default per-test rate and trial credit;
  - TechGuru GST details.

- [ ] **Step 1:** Write tests:
  - `reseller cannot list another reseller's lab`
  - `admin delete makes a request; super admin approves → lab suspended`
  - `createLab credits trial and seeds tests`
- [ ] **Step 2:** Run. Expect FAIL. Implement. Run. Expect PASS. Commit.

### Task 4: Wallet ledger

**Files:**
- Create: `src/server/wallet/wallet.ts`, `src/app/admin/wallets/*`, `src/app/(lab)/settings/wallet/page.tsx`
- Test: `tests/integration/wallet.test.ts`

**Interfaces:**
- Produces:
  - `topUp(tx, ownerType: 'lab'|'reseller', ownerId, amountPaise: bigint, opts: { userId; gstPaise: bigint; reason }): Promise<LedgerRow>`. GST is 18% of `amountPaise` and is recorded, not credited.
  - `transferResellerToLab(tx, resellerId, labId, amountPaise, userId): Promise<void>`
  - `chargeTests(tx, labId, invoiceId, testCount: number, userId): Promise<{ chargedPaise: bigint }>`. This throws `InsufficientBalanceError` and locks the wallet row with `SELECT … FOR UPDATE`.
  - `refundTests(tx, labId, invoiceId, testCount: number, userId, reason): Promise<{ refundedPaise: bigint }>`
  - `adjust(tx, ownerType, ownerId, signedPaise, userId, reason)`
- **Lab wallet page:** balance, ledger, and a "Request top-up" button that creates a notification for the Super Admin.

- [ ] **Step 1:** Write tests:
  - `topUp 100000 paise credits 100000, records gst 18000`
  - `chargeTests at rate 500 × 3 = 1500 debit`
  - `insufficient balance throws and writes nothing`
  - `concurrent charges never take balance below 0` (two parallel transactions on PGlite or the same pool)
  - `reseller transfer moves balance`
- [ ] **Step 2:** Run. Expect FAIL. Implement. Run. Expect PASS. Commit.

### Task 5: Registration, billing and invoices

**Files:**
- Create: `src/app/(lab)/patients/register/page.tsx`, `src/server/billing/{register.ts,numbering.ts,cancel.ts}`, `src/app/(lab)/billing/*`, `src/app/(lab)/patients/*`, `src/app/(lab)/doctors/*`, `src/server/print/receipt.tsx`
- Test: `tests/integration/billing.test.ts`, `tests/unit/numbering.test.ts`

**Interfaces:**
- Consumes: `chargeTests`, `refundTests`, `withLab`, `normalizeIndianMobile`.
- Produces:
  - `registerCase(labId, input: { idempotencyKey; patient: { id? ; salutation; name; gender; age: { y; m; d } | dob; phone?; address? }; doctorId?; testIds: string[]; discount?: { type: 'flat'|'pct'; value }; payment: { mode: 'cash'|'upi'|'card'; receivedPaise } }, userId): Promise<{ invoiceId; caseId; invoiceNumber }>`. This creates the invoice, items, payment, a case in stage `sample_collection` (or `payment_pending` if due > 0 and the lab requires payment), and one sample per distinct sample type. It charges the wallet for the tests with price > 0.
  - `nextInvoiceNumber(tx, labId, date: Date): Promise<string>`
  - `addTestsToInvoice(...)`
  - `cancelInvoice(labId, invoiceId, reason, userId)`. This refunds only the tests whose sample is not collected.
  - `collectDue(...)`
- **Registration page:**
  - phone first, which finds a returning patient;
  - the salutation buttons Mr/Mrs/Ms/Baby/More, with gender auto-set;
  - age in Y/M/D;
  - the doctor picker;
  - the test picker showing price;
  - total, discount and payment;
  - the button "Save & Generate Bill";
  - an A4 / 80 mm receipt print.

- [ ] **Step 1:** Write tests:
  - `nextInvoiceNumber FY rollover` (2026-03-31 → `DPL/25-26/…`; 2026-04-01 → `DPL/26-27/000001`)
  - `start number honoured`
  - `register twice with same idempotencyKey → one invoice, one debit`
  - `zero-price test not charged`
  - `cancel before collection refunds; after collection keeps charge and logs "no refund: sample collected"`
- [ ] **Step 2:** Run. Expect FAIL. Implement. Run. Expect PASS. Commit.

### Task 6: Test catalogue

**Files:**
- Create: `src/server/catalog/{master-tests.ts,seed.ts}`, `src/app/(lab)/tests/*`
- Test: `tests/integration/catalog.test.ts`

**Interfaces:**
- Produces:
  - `MASTER_TESTS: MasterTest[]`. This covers every test in spec §11, with units and adult ranges, and child ranges where standard (CBC, for example).
  - `seedLabTests(tx, labId): Promise<number>`
  - Lab-side CRUD for tests, parameters and ranges, and categories. Prices are editable inline.
  - A one-time banner: "Reference ranges are defaults. Your pathologist must check them before use."

- [ ] **Step 1:** Write tests:
  - `seed creates CBC with Hb param unit g/dL and M/F ranges`
  - `lab A editing price does not change lab B`
- [ ] **Step 2:** Run. Expect FAIL. Implement. Run. Expect PASS. Commit.

### Task 7: Samples, result entry and pathologist review

**Files:**
- Create: `src/app/(lab)/samples/*`, `src/app/(lab)/reports/entry/*`, `src/app/(lab)/reports/review/*`, `src/server/results/{ranges.ts,flags.ts,entry.ts,review.ts}`, `src/server/print/label.tsx`
- Test: `tests/unit/ranges.test.ts`, `tests/integration/results.test.ts`

**Interfaces:**
- Produces:
  - `pickRange(ranges: ParameterRange[], p: { ageDays: number; gender: 'M'|'F'|'O' }): ParameterRange | null`. The most specific gender wins over `any`, then the narrowest age band.
  - `flagValue(value: number, r: ParameterRange): 'N'|'H'|'L'|'CH'|'CL'`
  - `collectSample(labId, sampleId, userId)`. This sets `accession = YYMMDD-NNNN` and moves the case forward once all its samples are collected.
  - `saveResults(labId, caseId, values: { itemId; parameterId; value: string }[], submit: boolean, userId)`
  - `approveCase(labId, caseId, userId)`. This requires `reviews.approve`, creates `reports` with a token, renders the PDF (Task 8) and moves the case to `report_ready`.
  - `rejectCase(..., note)` and `requestRevision(..., note)`
- Barcode label: 50×25 mm by default, with Code-128 accession, patient name and test codes.

- [ ] **Step 1:** Write tests:
  - `pickRange picks 0-30 day band for ageDays=10`
  - `gender-specific beats any`
  - `flagValue 17.5 vs 13-17 → H; crit 25 → CH`
  - `technician cannot approve`
  - `approve creates report with 22-char token`
- [ ] **Step 2:** Run. Expect FAIL. Implement. Run. Expect PASS. Commit.

### Task 8: Report PDF, QR code, verify page and WhatsApp share

**Files:**
- Create: `src/server/report/{render.tsx,pdf.ts,templates/{modern,classic,letterhead}.tsx}`, `src/app/r/[token]/{page.tsx,pdf/route.ts}`, `src/app/(lab)/reports/page.tsx`, `src/app/(lab)/settings/print/*`
- Test: `tests/integration/report.test.ts`

**Interfaces:**
- Consumes: `lab_settings`, `signatories`, approved results.
- Produces:
  - `renderReportPdf(labId, reportId): Promise<string /* file path under /data/reports */>`
  - `whatsappLink(phone: string, text: string): string`. This returns `https://wa.me/91XXXXXXXXXX?text=…` with the report link.
- **Layout:**
  - A4 portrait. Either the uploaded letterhead image as a full-page background with a content safe area set in settings (top and bottom margins in mm), or a header generated from lab info.
  - Patient block, then per test: parameter, result (H in red / L in blue if enabled, bold), unit and reference range; plus method if enabled.
  - Signatures: the approving pathologist plus "always print" signatories.
  - Footer disclaimer, QR code (to `/r/<token>`), Code-128 invoice barcode, page x/y, and the "End of report" line.
- **Fonts:** embed Noto Sans and Noto Sans Devanagari.
- **Doctor Path Lab's default footer text** is set from the lab settings, not hard-coded.

- [ ] **Step 1:** Write tests:
  - `pdf renders Devanagari name`
  - `verify page shows initials and no result values`
  - `revoked token returns 404`
  - `whatsappLink formats +91 number`
- [ ] **Step 2:** Run. Expect FAIL. Implement. Run. Expect PASS. Commit.

### Task 9: Dashboard, workflow queue, settings, staff and audit; marketing page

**Files:**
- Create: `src/app/(lab)/page.tsx`, `src/app/(lab)/workflow/*`, `src/app/(lab)/settings/{lab,branding,staff,roles,activity}/*`, `src/middleware.ts` (host routing: `MARKETING_HOSTS` → `(marketing)`), `src/app/(marketing)/page.tsx`
- Test: `tests/e2e/full-flow.spec.ts`, `tests/e2e/responsive.spec.ts`

**Interfaces:**
- **Dashboard:** counts per stage, work waiting, recent cases, wallet balance with the low-balance warning, and the setup checklist (lab info, letterhead, signatures, test prices, first patient).
- **Workflow queue:** stages per spec §9.7, priority, filters and an Actions dropdown.
- **Marketing page:**
  - Lab Sarthi hero;
  - a feature list;
  - a "Wallet pricing: pay only per test, no monthly fee" section (rate pulled from platform settings);
  - an enquiry form, which emails the Super Admin and stores the enquiry;
  - a "Login" link to `app.labsarthi.in`.
- **Audit log:** entries for patient edits, results, approvals, wallet moves and settings.

- [ ] **Step 1:** Write `tests/e2e/full-flow.spec.ts`: super admin creates a lab with ₹100 credit → the owner logs in with a password → sets the rate → registers a patient with CBC + LFT → the wallet shows 2 charges → collects → enters results → the pathologist approves → `/r/<token>` opens and the PDF downloads → the WhatsApp link is present.
- [ ] **Step 2:** Write `tests/e2e/responsive.spec.ts` at 360, 768, 1366 and 1920 widths, in light and dark mode, on login, register, entry, workflow and admin labs. Assert no horizontal scroll, and no button under 44 px tall.
- [ ] **Step 3:** Run with 1 worker, under the heavy lock. Expect PASS. Commit.

### Task 10: Container and deploy files

**Files:**
- Create: `Containerfile` (multi-stage; Node LTS; `playwright install --with-deps chromium`; non-root; `NODE_ENV=production`; the Next standalone output), `deploy/compose.yaml` (app on `127.0.0.1:4310` → 3000, `postgres:16` with volume `labsarthi-pg`, memory limits app 1536m and db 1024m, `/data` volume for files), `deploy/migrate.sh`, `deploy/backup.sh` (nightly `pg_dump`, keeps 14), `deploy/apache-labsarthi.conf` (example proxy include for `app.labsarthi.in`, `labsarthi.in` and `www`), `scripts/create-super-admin.ts` (CLI: email; prints an invite link)
- Test: `npm run build` succeeds, and `npx vitest run` passes.

- [ ] **Step 1:** Write the files above. Verify that `npm run build` and `npx tsc --noEmit` pass. Commit.
