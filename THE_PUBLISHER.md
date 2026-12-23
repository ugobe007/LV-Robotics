# THE PUBLISHER — one reviewed edition, three channels

THE BROADCAST demonstrated a one-recipient test. It is transport evidence, not
permission to send to members. This mission connects the existing Editorial Desk,
website release, Subscriber Bridge, and Resend into a final **review-only** packet.
No new secrets, API integrations, deployment triggers, or send jobs.

## Each week

1. Collect daily feeds and download the editorial packet; use the existing
   Editorial Desk (EDITOR_IN_CHIEF.md). Review every source, evidence label,
   headline, original analysis and any background designation. Review ReadyForRobots
   attribution on research. The President's Perspective requires Bob's specific
   approval; never infer or auto-sign it. Export the approved edition JSON somewhere
   private outside the repository.
2. Prepare the website files with prepare_editorial_release.py, submit a reviewed
   website PR, merge only after CI, and use the existing Fly release procedure.
   A new issue is NOT published by merging this Publisher tooling PR. Do not
   overwrite an existing edition. The December 22 CES test is not automatically
   a second published issue; choose the issue date and editorial copy independently.
3. Render the approved edition and compare it to the prior inbox test. Use
   THE_BROADCAST.md to perform an exact-content owner test **only if no matching
   receipt already exists**; do not resubmit a successful or ambiguous attempt.
   Confirm actual delivery and rendering. A change of content needs a new test.
   Record the approved packet's current test digest and the accepted email ID.
4. Follow SUBSCRIBER_BRIDGE.md. Verify the enrollment/consent system in the
   correct project, collect fresh complete private snapshots, reconcile manually
   and respect all provider suppressions. Confirm the dedicated Resend segment's
   actual eligible recipient count. Zero consented recipients means no broadcast.
   A Meetup membership or a verified website account is not newsletter consent.
5. Run the Publisher gate below; it reads only the fixed public www website and
   compares the deployed issue HTML byte-for-byte to the approved edition, checks
   the archive manifest and release marker, then checks the fresh reconciliation,
   exact private test receipt and operator attestations. It creates a private
   review packet, never a public post.

From the repository root, substitute the actual values (do not use placeholders):

```sh
python3 scripts/publisher_packet.py \
  "$HOME/path-to-approved-edition.json" \
  "$HOME/.lv-newsletter-consent.json" \
  "$HOME/.lv-newsletter-audience.json" \
  --commit ACTUAL_DEPLOYED_COMMIT_SHA \
  --delivered-test-id ACTUAL_DELIVERED_TEST_EMAIL_ID \
  --provider-count ACTUAL_ELIGIBLE_RECIPIENT_COUNT \
  --mailing-address "ACTUAL ORGANIZATION MAILING ADDRESS" \
  --owner-reviewed \
  --output "$HOME/lv-publisher-reviewed-packet"
```

Omit --output for checks only. The output directory must be new, outside the
repository and private (0700); each file is private (0600). Never put the
approved input, audience snapshots, receipt or output in GitHub/CI/chat.
Use --owner-reviewed only after personally confirming the sender is verified,
the address is valid, the exact test arrived and rendered correctly, provider
suppressions are honored and the real recipient count matches.

The packet includes newsletter.html, LinkedIn and X draft text, and review.json
with the edition, exact public URL, release commit, draft digests, counts and
test fingerprint. It deliberately has no contact identities. The script refuses
an unapproved, stale, changed or unpublished edition and a stale, incomplete,
unreconciled or empty audience. It does not verify external editor identity,
mailbox delivery, mailing address accuracy, contact export completeness or
provider suppression independently; those are operator responsibilities. A
private receipt proves only API acceptance, not delivery. No external email API
call is made. The two social drafts are generated suggestions, not approved posts.

## Final human gate (must happen again before each external action)

- Open the private newsletter HTML and review it. Use the Resend Broadcast
  editor, not the transactional Emails endpoint, with the exact dedicated
  LV Robotics Newsletter segment and branded sender. Confirm the subject and
  rendered native unsubscribe link (Resend docs:
  https://resend.com/docs/api-reference/broadcasts/create-broadcast).
  If the editor changes the content, rerun review and the appropriate test.
- Refresh consent and provider snapshots immediately before sending; require zero
  create/add/remove, a positive equal count, no unresolved suppressions and the
  correct segment. The report is time-limited evidence, not a send permit.
  If anything changes, stop, redo the review; do not schedule unattended delivery.
- Obtain explicit approval of this issue and recipient count before manually
  sending via Resend. Record the resulting broadcast ID and check delivered,
  bounced and unsubscribed counts in the provider dashboard. Never blindly retry.
- LinkedIn and X are independently reviewed and manually posted on their respective
  platforms only after approval. Social drafts may be customized and do not
  constitute approval by the President. Review titles, links and platform limits.
- If zero recipients, keep the web edition and social review separate; do not
  force any audience import to obtain a positive count.

No schema changes, live sends, production site changes, memberships, contacts,
credentials or social posts are part of this tooling PR. The existing daily news
and weekly draft schedules are unchanged.

## CES 2027 special edition (December 23, Las Vegas time)

The publishing PR includes the proposed public edition and archive/featured entries.
Do not deploy before December 23 Pacific time. The public editorial source
`editorial/broadcasts/ces-special-edition-source.json` deliberately retains
`approved: false`; it is not a private approved release and cannot be sent as-is.
After approving the PR and verifying the publication date, the owner can copy
that source outside the repository, explicitly set `approved: true` in the
private copy, and run the exact-edition private inbox test. The prior five-story
test receipt does not authorize this expanded edition. The social review file
matches the two generated drafts and includes the direct issue URL and hashtags.
The next event is a save-the-date only; no venue, time or theme is claimed.

The verified Resend segment is `defb6ebf-adc3-4b02-92f7-342e6ea17ff7`.
The previous identifier was incorrect. The last observed segment was empty;
verify current consent, suppressions and recipient count before a subsequent
separately authorized broadcast. No member/contact sync or send is part of this PR.


## THE FIRST BROADCAST — December 23 editorial revision

This separately reviewed correction replaces the December 23 issue in place,
preserving its public edition URL, and updates the archive/featured metadata and
both review-only social drafts. The 14-day countdown is specific to December 23;
recheck it on the actual posting date. The President's Perspective remains
proposed until Bob specifically approves the wording. The repository source
stays unapproved, so it cannot be used directly to send a test or marketing email.

Scheduled reconciliation run 51433831772 completed in apply mode at
20:44 UTC on December 23: create=0, add=0, remove=0, keep=1, suppressed=0.
This is historical evidence, not a current audience count or send permit.
After approving the editorial revision, merge and deploy the exact reviewed
commit, verify all three domains, create a fresh private approved edition copy,
and obtain a new exact-content owner test (do not reuse any receipt from the
prior revision). Follow the existing Publisher gate and verify current provider
suppressions, consent and actual recipient count. No broadcast or social
publication is authorized by this PR.
