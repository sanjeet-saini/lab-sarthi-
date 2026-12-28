# Codex brief: Lab Sarthi phase 1 (must go live today)

## Goal
Build phase 1 of Lab Sarthi, a multi-lab pathology lab SaaS, as described in this repo:
- **Plan (follow it task by task, in order):** `docs/superpowers/plans/2026-11-17-lab-sarthi-phase1.md`
- **Spec (the source of truth for behaviour):** `docs/superpowers/specs/2026-11-17-lab-saas-design.md`. Read §5, §7–§11, §10a, §13, §14a, §15a and §15b.
- **Feature reference:** `docs/reference-drlably-notes.md`. Copy the workflow only, never another product's name, wording or look.

The repo has only docs. You create the Next.js app at the repo root.

## Scope
- Phase 1 only (spec §15b). Do NOT build phase 2 items: Excel import, AiSensy, culture and sensitivity, partner labs, commission reports, tax-invoice PDF, reseller margin report, panels and packages, formulas, amended versions.
- Every task's tests from the plan must exist and pass. Write tests first.

## UI quality
- A clean, modern, professional medical-SaaS look; teal/blue accent; dark mode.
- Fast keyboard-friendly registration.
- Mobile-first: works at 320 px up to 2560 px.
- The login page follows the layout described in plan Task 2 (dark card, gradient primary button, white SSO buttons), branded "Lab Sarthi".

## House rules (also in E:\Codex\global\AGENTS.md)
- **Dropdowns:** every dropdown / select has a live search box.
- **Row actions:** one searchable "Actions" dropdown per row; no duplicate buttons.
- **Links:** customer- and patient-facing links open in a new tab (`target="_blank" rel="noopener"`).
- **Edit panels:** every edit panel with Save also has a Cancel that restores the saved values.
- **Phones:** Indian mobile only (10 digits starting 6–9), stored as `+91 XXXXXXXXXX`, validated in the field and on the server.
- **Record pickers:** search name + email + phone; options show name + phone + email + linked info; "+ Add new …" is always present and opens an inline modal; the new record is selected on save.
- **No internal system names** in customer-facing text.
- **Secrets:** never committed. Provide `.env.example` only.

## Do not touch
Anything outside this repo/worktree. Do not deploy and do not SSH anywhere. Claude deploys.

## Heavy jobs
`npm install`, `next build`, the full vitest and Playwright runs:
- take the lock `mkdir E:\Tools\agent-locks\heavy.lock` (write the task name inside);
- delete the lock after;
- wait and retry if the lock exists;
- Playwright runs with 1 worker; close browsers and dev servers when done.

## Verify before you finish
- `npx tsc --noEmit` is clean.
- `npx vitest run` passes.
- `npm run build` succeeds.
- `npx playwright test --workers=1` passes. If Chromium can't run in your sandbox, say so in the report.

## Report (last.md)
Keep it short:
- what was built per task;
- the test counts;
- anything skipped or stubbed, and why;
- the exact commands to run migrations and create the first super admin.
