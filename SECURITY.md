# Race analysis release gate

The deployed edge-function entrypoint is deliberately unavailable for paid AI analysis.
The dashboard's non-AI telemetry features remain unchanged. An OpenAI credential alone
cannot enable paid inference. Supabase JWT verification is enabled as defense in depth,
not as evidence of user authorization.

Before restoring the completion handler, require verified non-anonymous users,
explicit server-managed access grants, persistent atomic per-user and project quota
reservation, bounded streamed request bodies and numeric telemetry ranges, trusted
driver identifiers (never arbitrary instructions), prediction output allowlists and
an independently tested deployment configuration. Use synthetic telemetry in tests.

Protected handler now has synthetic verification for authorization, explicit grant,
atomic quota-reservation interface, 32 KiB streamed body limit, bounded telemetry
and fixed output labels (no model-supplied text or unrecognized drivers). Existing
AI coverage gate remains 100% for lines, branches, statements and functions.
Production index intentionally supplies no access adapters. Verified Supabase
identity/grant lookup and durable per-user/global quota backend are mandatory
before enabling paid inference; no production settings or deployment were changed.
