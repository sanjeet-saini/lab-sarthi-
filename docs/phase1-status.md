# Phase 1 implementation queue

Worktree: `feature/phase1`. Deployment and live checks belong to Claude.

| Task | Status | Evidence |
|---|---|---|
| 1 Scaffold, database, tenancy | Verified complete | Phone 8 + tenancy 9 passing; actual migrations with app_user RLS |
| 2 Authentication | Verified complete | Auth 18, auth security 7, SSO 6, pinned HTTPS 20 and HTTP 3 passing |
| 3 Platform administration | Verified complete | 12 passing; dependency checks restored with real wallet/catalogue |
| 4 Wallet | Verified complete | Wallet 10 + request notifications 5 passing |
| 5 Registration and billing | Verified complete | Billing 13 + numbering 5 + receipt 4 + records 12 + cancelled-receipt route regression passing |
| 6 Test catalogue | Verified complete | 7 passing; 27 seeded tests with primary-source range references |
| 7 Samples, results, review | Verified complete | Ranges 4, workflow 11, barcode labels 2 and label API regression passing; revoke/re-approve preserves superseded snapshots |
| 8 Report PDF and public verification | Verified complete | Report 13 passing, including actual Chromium PDF regeneration, Devanagari text extraction and prior PNG visual QA |
| 9 Dashboard, records, settings, marketing, E2E | Verified complete | Workspace, marketing, settings/preview, navigation and routing checks; 15 browser tests passing |
| 10 Container and deployment files | Verified complete | Migration/bootstrap checks, package privacy 2 and backup 3 passing; roles/data backup and 14-copy retention verified locally |

Running: 0. Pending: 0. Verified complete: 10. Review fixes complete. Final full suite: 206/206 across 30 files. Playwright: 15/15 with one worker, including company-domain approval, report revocation/re-approval, an actual approved PDF download and 320, 360, 768, 1366, 1920 and 2560 px layouts in light/dark modes, 125/150% desktop zoom, long lab names and large rupee amounts. TypeScript and production build pass. Prior Chromium-generated A4 PDF and mobile/desktop screenshots were visually reviewed. Test servers and browser contexts are closed. Deployment and live verification belong to Claude.

Plan conflict handling: Task 3 references real helpers implemented in Tasks 4 and 6; its integration checks were completed after those dependencies. Code requests return identical generic responses for existing and unknown identifiers to prevent account enumeration; actual registered email masks are not exposed. No commits or deployment were performed.

Operator acceptance remains: apply migration 0008 and approve saved company-SSO configurations, configure real SMTP/SSO, prices, rates, trial credit and branding, have a pathologist validate seeded ranges, and verify PostgreSQL 16, restore, email delivery and container PDFs on the target host. Chromium defaults to no sandbox for Podman UID 10001. Local tests use PGlite and an isolated email sink. See last.md for review-fix details and README for restore steps.
