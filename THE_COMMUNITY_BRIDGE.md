# THE COMMUNITY BRIDGE — Phase I: private intake

The Meetup export is a membership roster, not the website's Auth database.
The owner has confirmed separate documented recurring-newsletter permission
outside Meetup for the reviewed export. This is an owner attestation, not a
consent timestamp from the CSV. Keep the supporting evidence privately.
Never infer consent merely from membership, presence of an email, or a future
Meetup export. Do not create Auth users or change newsletter preferences.

## One local preview (no credentials needed)

Keep the downloaded CSV outside this checkout. From LV-Robotics main after
merge, use the exact downloaded location:

```sh
python3 scripts/community_bridge.py "$HOME/Downloads/las-vegas-robotics-meetup_552a162c-cdf9-4b59-b43a-5845dce8a214_group_members.csv"
```

Adjust the location if needed. The output contains aggregate counts and an exact
file SHA-256; no addresses, names or individual member identifiers. Verify the
reviewed snapshot counts: 698 unique member IDs, 379 distinct email addresses,
319 without email. Email syntax is checked, not mailbox deliverability.

Optional private intake, only after reviewing the exact export and matching
documentation of permission for every address:

```sh
mkdir -m 700 "$HOME/lv-community-intake"
python3 scripts/community_bridge.py "$HOME/Downloads/las-vegas-robotics-meetup_552a162c-cdf9-4b59-b43a-5845dce8a214_group_members.csv" \
  --confirm-sha EXACT_PREVIEW_SHA256 --private-intake "$HOME/lv-community-intake/roster.json"
```

The output is a new mode-0600 file in a private directory, with only member ID,
email or null, batch evidence reference, recorded review time, and digest.
It is not a live subscription list. Do not share the file or evidence reference
in chat, GitHub, CI or website assets. Do not upload the raw CSV to the website.
If the export contains mixed permission statuses, stop pending individualized evidence.

## Phase II must be reviewed separately

The currently deployed sync accepts only verified website preferences. Direct
Resend bulk import would be inconsistent with that source of truth and could
be removed automatically. Before activation, design and rehearse an isolated
private Supabase registry for externally documented consent, plus durable
revocation (including website opt-outs/account changes and provider suppression).
Explicitly review data retention, exact target, access controls, backup and
rollback, and test both reconciliation paths (scheduled RPC and Publisher
export). Require no duplicate or suppression overrides and a bounded batch
replay. Existing explicit opt-outs, bounces and global unsubscribes win.
No changes to running schedules, keys, provider or database are made in Phase I.
Only an independently verified final recipient count may go through the Publisher
gate, with separate approval for each broadcast; do not send to all 379 by default.

Public stats are a point-in-time Meetup group count, not a website account or
newsletter subscriber count. The December 23, 2026 export is the source.
