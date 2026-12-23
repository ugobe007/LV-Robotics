# THE BROADCAST — operator runbook

## First preview (not a published issue)
`editorial/broadcasts/ces-preview-reviewed-sources.json` contains five source-checked stories from the Dec 22 editorial packet, with evidence labels. This is an unapproved special CES preview on the same day as Issue 01; do not label it a published second issue. The proposed President's Perspective and two social drafts are in `editorial/broadcasts/ces-preview-social-review.md`, and the unapproved President's Perspective is deliberately absent from the newsletter.

The owner selected bob@lvrobotics.org for the one-recipient test and ReadyForRobots as temporary sending domain. Selected sender identity: LV Robotics <newsletter@readyforrobots.com>. Confirm the domain is still verified in Resend. Never reuse the Supabase authentication SMTP key, and never paste a key into GitHub, a command argument, or chat.

## Offline branded preview
From the merged repository's root:
```sh
python3 scripts/newsletter_broadcast.py editorial/broadcasts/ces-preview-reviewed-sources.json --preview "$HOME/lv-robotics-ces-test.html"
open "$HOME/lv-robotics-ces-test.html"
```
This creates a new private file, refuses overwrites, and prints the exact test payload SHA-256. The file has an INTERNAL TEST banner, no tracking pixel, no audience or native unsubscribe token, and links to the already published archive.

## Owner-only test (optional)
Preferred: use Resend's Broadcast editor's explicit one-recipient test feature or the following separate interactive owner-only email API command. The script sends to exactly one hardcoded owner inbox, from the selected branded sender, using only POST /emails. It cannot send to a segment, add contacts, schedule, or post to social media. The subject includes TEST / REVIEW. Create a separate Sending access key restricted to readyforrobots.com if using the CLI. The key is requested privately in a terminal, not stored or logged.

After previewing, copy the SHA-256 from the previous command. Run:
```sh
python3 scripts/newsletter_broadcast.py editorial/broadcasts/ces-preview-reviewed-sources.json --send-test --confirm-sha <SHA256_FROM_PREVIEW>
```
Type the exact confirmation requested, then paste the dedicated key into the hidden terminal prompt. No live testing in CI. The script uses an idempotency key plus a local durable attempt marker; repeated identical payloads are blocked. If response is ambiguous or an error occurs, inspect the exact Resend email in its dashboard before taking further action. Do not delete the marker to retry blindly. API acceptance is not inbox delivery; confirm receipt, visual rendering, original links and sender yourself. Key scope and domain verification must be checked in Resend; the script cannot infer a key's permission scope.

## Publication and subscriber broadcast remain separate
1. Use the Editorial Desk to review the source packet, authorize President's Perspective only if Bob approves it, and export the approved edition. A website publishing PR still requires review. If publishing after the date in the draft, set the correct issue date and recalculate background status; refresh the news.
2. Run `supabase/newsletter-broadcast-preflight.sql` in the correct Supabase SQL Editor project **ubanpswucfkdvixityoe**. Share counts only. If the preferences table is absent, stop; do not activate or change schema during this mission.
3. Follow SUBSCRIBER_BRIDGE.md: export current consent and complete Resend segment snapshots privately; reconcile within 30 minutes, honor global/other suppressions, perform only manual segment updates, then re-export and require zero create/add/remove and positive verified recipient count. No raw contacts in the repo, CI, or chat.
4. After reviewing the approved edition, generate a separate marketing HTML draft using an actual valid organization mailing address:
```sh
python3 scripts/newsletter_broadcast.py /path/to/approved-release.json --marketing-draft "$HOME/lv-robotics-approved-broadcast.html" --mailing-address "ACTUAL organization mailing address"
```
Do not use placeholder text. The renderer validates shape and requires native Resend unsubscribe syntax. It does not verify physical mailing address accuracy or reviewer identity. The marketing HTML never goes through the one-recipient API path; that path always uses the internal test banner.
5. In Resend, use a Broadcast draft with only the dedicated LV Robotics Newsletter segment (defb6ebf-adc3-4b02-92f7-342e6ea17ff7), proper sender, native unsubscribe and valid mailing address. Inspect the final rendering, confirm the published website link, subscriber count, suppression, test inbox delivery, and obtain separate approval for subscriber delivery. Never use the individual email endpoint for mass marketing.
6. LinkedIn and X remain draft-only; review and post only after the owner explicitly approves. No scheduling or automation is created here.
