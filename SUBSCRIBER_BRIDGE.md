# THE SUBSCRIBER BRIDGE — operator runbook

## Scope and activation order
1. Review PR and wait for both existing site/Nginx checks and Subscriber Bridge verification. No production changes at merge.
2. In the **ubanpswucfkdvixityoe** Supabase SQL Editor only, run `supabase/newsletter-consent-activation.sql` once. It is transactional and deliberately fails if already installed. No backfill, no mutation of members or existing accounts. An auth email change invalidates the prior newsletter preference.
3. Verify in SQL Editor:
   ```sql
   SELECT count(*) AS preferences,
          count(*) FILTER (WHERE subscribed) AS opted_in
   FROM public.newsletter_preferences;
   SELECT relrowsecurity FROM pg_class WHERE oid='public.newsletter_preferences'::regclass;
   ```
   Expected initially: zero preferences, zero opted in, RLS true.
4. Deploy the merged revision to Fly using the existing release script. Visit the home page, News and Member Center. Verify sign-in, verified account-only opt-in, reload persistence, opt-out, and a non-opted-in account. A membership profile is optional and is not marketing consent. No invitations or codes.
5. Reconcile before **every** broadcast; do not send until the audience is verified and the draft separately approved.

## Consent and Resend boundary
- Only verified accounts explicitly clicking Subscribe are included. No legacy, membership, Meetup, or Mailchimp list import.
- Website unsubscribe removes eligibility immediately in Supabase. It is reflected in Resend at the next manual synchronization; no sends between the final reconciliation and publication except the approved, reconciled issue.
- Resend's native unsubscribe remains authoritative even if website preference says subscribed. Do not edit a contact's global unsubscribe flag or delete/recreate a suppressed contact. A future provider-side consent restoration flow must be separately designed.
- Dedicated segment: **LV Robotics Newsletter**, ID `defb6ebf-adc3-4b02-92f7-342e6ea17ff7`. Do not change General or other segments. No global deletes. Never use the SMTP/auth sending key for contact administration.
- No full-access API key is required for the manual workflow. The offline script does not connect to Resend. Keep identities out of CI, repository files, logs and chat. The plan contains only addresses, not names or membership metadata.
- A removed contact stays in the global audience with its existing unsubscribe setting; only segment membership is changed. Global unsubscribes are never overridden. Also honor any additional Resend provider suppression or bounce state; do not attempt to bypass it.

## First preview
Run `supabase/newsletter-consented-export.sql` in the owner SQL editor after confirming the exact project. Copy the single JSON object's value (not the outer SQL Editor row array) to a private local file outside the repository, e.g. `$HOME/.lv-newsletter-consent.json`, mode 600. Keep it off cloud/shared storage.
Prepare a second private local JSON file using the current full Resend Contacts list and dedicated segment membership. Inspect the complete lists including global unsubscribes (not just the segment). Only mark complete when all pages are reviewed and every contact's status is known. With an empty audience, the contacts array is empty. The timestamp must be the actual capture time.
Example shape, entirely synthetic:
```json
{
  "segment_id": "defb6ebf-adc3-4b02-92f7-342e6ea17ff7",
  "segment_name": "LV Robotics Newsletter",
  "generated_at": "2026-12-22T18:00:00Z",
  "complete": true,
  "contacts": [
    {"email": "fixture@example.invalid", "unsubscribed": true, "in_segment": false}
  ]
}
```
Use fresh snapshots (within 30 minutes). From repo root:
```bash
python3 scripts/newsletter_bridge.py "$HOME/.lv-newsletter-consent.json" "$HOME/.lv-newsletter-audience.json"
```
The preview prints aggregate counts only. For local operator review add `--private-plan "$HOME/.lv-newsletter-plan.json"` (new file, mode 600; cannot overwrite; outside repository). Never share or commit those files.
- Remove from the dedicated segment first, then for each create/add candidate confirm the contact is still opted in and not suppressed globally. Create a new contact only if genuinely absent, never update an existing contact's unsubscribe flag. Add to this segment only. Do not mass-import or overwrite existing contacts.
- Re-export both sources and run the preview again. Require zero create, add_existing and remove_from_segment. Suppressed contacts are held; review the final recipient count and confirm provider suppression. If any new withdrawal arrives, repeat reconciliation before sending. No automatic send or subscription sync job is created.
- Delete local snapshots/plans securely when no longer needed. The repository and CI must contain synthetic fixtures only.

## Sending remains on hold
The weekly newsletter draft, LinkedIn and X drafts remain for editorial review. Confirm a separate verified marketing sender, organization mailing address, native unsubscribe link, final copy and the recipient segment before authorizing a broadcast. Resend's authentication SMTP configuration is unchanged.
