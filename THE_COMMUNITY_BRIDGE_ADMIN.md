# THE COMMUNITY BRIDGE — Admin preview (no new API keys)

The local Phase II Resend request failed twice, while the deployed scheduler
successfully reconciled the existing subscriber. This PR adds an isolated
read-only mode to the existing newsletter-sync Edge Function, reusing the
dedicated server-side contact key, and a Community Bridge panel in the existing
super-administrator dashboard. No new secrets, new resources, schema changes,
automatic enrollment or sends. The scheduler's apply code and guards are unchanged.

## Activation after CI and review
Owner must deploy the reviewed function to the exact existing project, with JWT
verification retained:
```sh
git switch main && git pull --ff-only origin main
supabase functions deploy newsletter-sync --project-ref ubanpswucfkdvixityoe --use-api
```
Then release the site from the reviewed current main commit using the established
manual release script. No credential creation or secret resets are necessary.
Do not use --no-verify-jwt. No deployment is performed by merge.

Visit https://www.lvrobotics.org/admin.html using the existing signed-in verified
super-admin session. Select Community Bridge, choose the original December 23
Meetup CSV and click Run reconciliation preview. No passwords or provider keys
are requested by the panel. An expired admin session still requires the normal
website login. Only counts appear; share counts, never the raw file or identities.
The original file stays local; the browser validates its exact reviewed digest
and sends only the 379 normalized email addresses to the fixed Edge HTTPS endpoint.
The function accepts only that exact canonical list, validates the authenticated
user and role server-side before processing, rejects other origins, and rechecks
authorization before responding. No raw rows, API keys or member names are
persisted or logged by the new code. Supabase and Resend may retain their ordinary
request metadata; the preview intentionally sends no emails to Resend.

## Scope and failure behavior
Supabase reads use the existing service key only on the server, read-only GETs
for Auth users and preferences and the existing read-only consent RPC. Provider
requests are GET only, including contacts, exact segment and suppressions. The
new browser route is disjoint from the token-protected scheduler's apply modes.
Complete database and provider snapshots are repeated; malformed counts, auth
drift, inconsistent data or upstream failures stop with a stage-only error. These
checks are not an atomic snapshot, and the browser flow is not yet live-tested.
Any future activation still requires the separate private consent registry,
durable revocation design, batch tests and explicit review. No subscriber counts
are assumed until the live preview passes. Never directly import the roster into
Resend while the existing scheduler owns the segment.
