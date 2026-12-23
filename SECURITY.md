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
