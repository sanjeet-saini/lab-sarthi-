# Trial and contact configuration

Apply numbered migration `0010_named_plans_trials.sql` through the existing migration runner before starting this version. The migration replaces the old platform defaults once with Starter, Growth and Pro, preserves per-lab overrides and stored charges, and adds trial claims, verification requests and reminder receipts. Custom enquiries use the existing enquiries table.

The three automatic plans are marginal and reset monthly in Asia/Kolkata. Free cases are excluded. A first paid credit (including an authorised reseller transfer) converts a trial immediately. Paid credit never expires. Trial credit is tracked separately; unused trial credit expires after seven days, including after conversion to a paid account. Purchased credit never expires. Refunding a trial-funded case after expiry cannot turn lapsed credit into spendable credit. Extending an expired trial changes its end date, with an audit entry; it does not recreate already expired credit.

`PUBLIC_SUPPORT_EMAIL`, `PUBLIC_PHONE_NUMBER`, `PUBLIC_WHATSAPP_NUMBER` and `PUBLIC_CONTACT_ADDRESS` control public contact details. Defaults are the owner's supplied details. An explicitly empty WhatsApp value hides all WhatsApp links. Public pages generated statically receive contact values at build time, so rebuild when changing public contact configuration.

`LEAD_NOTIFY_EMAIL` is a separate notification destination. Leave it empty to store leads without sending notification emails. Notifications never fall back to the public support address. Signup verification and trial reminders go to the lab owner and require the existing SMTP configuration.

Configure a random `TRIAL_JOB_SECRET` of at least 32 characters. A scheduler should run `node scripts/run-trial-maintenance.mjs` nightly with `APP_URL` and `TRIAL_JOB_SECRET` in its environment. The script calls authenticated `POST /api/jobs/trials`; it never prints the secret. This worktree does not install a production scheduler. Trial expiry also runs on authenticated app access and before case registration, independently of the scheduler. Day-five and expiry reminder receipts prevent repeated or concurrent jobs from sending a reminder twice. Failed delivery is retried on the next scheduled run.

Run browser suites serially under the shared heavy lock, with one worker:

```powershell
$env:CHROMIUM_EXECUTABLE_PATH='C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:E2E_MARKETING_HOSTS='127.0.0.1'
npx playwright test tests/e2e/public-site.spec.ts --workers=1
# Windows PowerShell removes empty environment variables; set the explicit empty value in Node.
node -e "process.env.PUBLIC_WHATSAPP_NUMBER='';process.argv=['node','playwright','test','tests/e2e/public-site.spec.ts','--grep','WhatsApp follows','--workers=1'];require('./node_modules/@playwright/test/cli.js')"
Remove-Item Env:E2E_MARKETING_HOSTS
npx playwright test --grep-invert 'all public|pricing calculator|contact form|custom pricing enquiry|WhatsApp follows|unknown pages' --workers=1
```
