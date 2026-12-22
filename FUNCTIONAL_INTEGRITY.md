# Functional integrity — December 21, 2026

## Inquiry boundary

The legacy contact handler reset the form and asserted recording without a delivery mechanism. The sponsorship form had neither a working submission backend nor named input fields. Neither establishes that past messages were received. This change replaces both with explicit local email drafts, preserving the existing published recipients (info@lvrobotics.org and partnerships@lvrobotics.org). Nothing is submitted, stored or sent by the site. The visitor must open their own mail client, review and send. Direct address links are available without JavaScript. Mailbox ownership, deliverability and historical inquiry recovery remain unverified.

## Database boundary (read-only account and table inventory)

Website configuration references project `ubanpswucfkdvixityoe` (membership and event code). That project was not listed by the connected account inventories inspected. The connected project named Las Vegas Robotics is `tzitghqmrmsxddysxhvc`. Its connector table inventory reported members: 0, posts: 28, events: 5, event_attendees: 0, gallery: 38, each with RLS enabled. These are connector-reported counts, not independently verified SQL totals. An attempted read-only metadata query did not return a result; no public inquiry table was listed. The inventory does not establish which database has authoritative membership or events. RLS enabled alone is not a policy audit.

Do not switch project IDs, create inquiry tables, migrate data, alter credentials, or enable signup on this basis. Before backend implementation, confirm the website-configured project's account and access, audit tables, counts, auth and RLS policies read-only, and reconcile data with the connected project. Verify the actual recipient mailboxes, then design authenticated and rate-limited delivery with confirmed success only after durable acceptance. Test using synthetic inputs in a nonproduction environment. Keep the existing signup safety gate until independently verified.

DNS and production deployments are outside this PR.
