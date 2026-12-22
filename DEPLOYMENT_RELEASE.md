# LV Robotics release runbook

Production source: ugobe007/LV-Robotics, main. Expected existing Fly app: lv-robotics. Public URLs: https://lv-robotics.fly.dev, https://www.lvrobotics.org and https://lvrobotics.org.

PR merges and daily news review do not deploy. Do not attach a second auto-deploy integration or create a new app, rotate tokens, change DNS, or modify Supabase to address stale HTML. Fly's dashboard requires operator access; before rollout independently confirm app ownership, current image/release, machine health, both custom-domain certificates/DNS and a rollback image/release. If any result is unexpected, stop and investigate. The preflight prints Fly's reports but does not interpret their health or prove that no external deployment integration exists. Review these reports yourself.

On an authenticated Mac terminal, in the local LV-Robotics checkout:
```bash
git fetch origin main
git switch main
git pull --ff-only origin main
SHA="$(git rev-parse origin/main)"
bash scripts/release_site.sh "$SHA"
```

After reviewing the report, checking PR CI for the selected commit, and explicitly approving the release, run:
```bash
bash scripts/release_site.sh "$SHA" --deploy
```

The script rejects a different repository or stale SHA, requires typed confirmation, exports only that tracked commit and deploys the existing app. The immutable image includes a non-secret release SHA at /release.json. Verification reads direct Fly, www and apex hosts and checks provenance plus key route content. A failed verification is not proof of rollback; stop and inspect Fly's release history, app, certificates, redirects and actual site. Do not blindly redeploy. Use the previously recorded healthy image/release for manual rollback only after explicit operator approval. Non-operator CI builds and tests locally; there is no production deployment workflow or new token.

For manual cross-check:
```bash
python3 scripts/verify_release.py --commit "$SHA"
```

Append-only editorial work: daily news remains PR-reviewed; weekly newsletter and LinkedIn/X remain review-only drafts. A separate release is needed after merging reviewed news. Never email members or publish social posts automatically.
