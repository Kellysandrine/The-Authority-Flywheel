# Authority Flywheel follow-up requests

The free plan stays open to all visitors. The optional form asks for an email and carries over only the two selected answers. It does not send email or subscribe anyone to a newsletter. Respond only about the requested plan and honor removal/opt-out requests before any further contact.

## Before enabling capture

1. Confirm where the email records may be stored, who may access them, the retention period and a privacy contact. Rwanda’s Data Protection and Privacy Office explains local and cross-border storage requirements: https://dpo.gov.rw/dpp-law/sharing-transferstorage-and-retention-of-personal-data.
2. Deploy this reference Node.js 24 service on approved infrastructure, behind an HTTPS reverse proxy, on a persistent private volume. Give only the service operator access to the database and any backups. Set `LEADS_DB` to a private absolute file path, `RETENTION_DAYS` to the approved positive number of days and `LEADS_ORIGIN=https://www.kellysandrine.com` (no trailing slash). Start with `node lead-service/server.mjs`. Expose only `/leads`; the application listens on localhost. Run one instance against the SQLite file. Do not log request body or email anywhere in the proxy or host. Apply proxy-side per-IP throttling; if the local proxy overwrites `X-Real-IP` with the verified remote address, also set `TRUST_LOCAL_PROXY=1`. Never forward a client-supplied IP header unmodified. Schedule deletion for expired records in backups too.
3. Publish the approved public privacy notice with actual contact, purpose, location and retention details. Then fill `data-endpoint` and `data-privacy-url` on `#lead-panel` in `index.html`. With either value missing, the live form stays hidden. Make synthetic tests against a separate private test database; never test with someone else’s email.
4. On the private host, `node lead-service/server.mjs export` exports records as JSON to stdout (handle output as confidential; do not send to unapproved systems). `node lead-service/server.mjs delete address@example.com` removes a matching record. No site-side admin or export endpoint is exposed.

For a Vercel branch preview or localhost, add `?lead_capture_demo=1` and complete both questions. The demo accepts only `trial@example.com` and neither makes a request nor writes a record. No demo is available on the live custom domain.
