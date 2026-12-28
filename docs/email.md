# Email delivery

All application email uses `src/server/auth/mailer.ts`: invitations, login and
password-reset codes, trial reminders and lead notifications share this transport.

Set `ZOHO_EMAIL_API_KEY` to the complete authorization value (including the
`Zoho-enczapikey` prefix) to enable HTTPS API delivery. Keep this secret in the
deployment environment. `ZOHO_EMAIL_API_URL` is optional and defaults to
`https://cpaas.zoho.in/v1.1/email`; custom endpoints must use HTTPS.

The sender address comes from `SMTP_FROM` (a bare address or display-name mailbox),
falling back to `noreply@labsarthi.in`, with sender name `Lab Sarthi`. The API path
does not load database SMTP settings. Recipients can be bare addresses or
`Name <address>`. Callers select content from `src/server/email/templates.ts` and can supply
`replyTo`. The shared layout renders branded HTML and a plain-text alternative
for both transports. In development, open `/dev/emails` to inspect sample
messages without sending mail.

Delivery requires HTTP 2xx and `data[0].code` equal to `EM_104`. Other responses
throw an error including HTTP status and provider code/message. Network errors,
ten-second request timeouts and HTTP 5xx receive at most two retries, delayed
250 ms then 500 ms. Other failures are not retried. A timeout after provider
acceptance can result in duplicate delivery. Errors exclude request bodies and
credentials; reflected full bodies and API keys are redacted from provider errors.

An empty or whitespace-only API key preserves existing SMTP delivery, including
encrypted platform SMTP settings and environment fallback. API failure never
silently falls back to SMTP. Existing test transport and local E2E capture hooks
still take precedence and do not deliver external email.

Verify locally with `npx tsc --noEmit`, `npx vitest run` and `npm run build`.
