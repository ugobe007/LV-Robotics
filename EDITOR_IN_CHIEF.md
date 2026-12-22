# THE EDITOR-IN-CHIEF — review and release
The Editorial Desk is inside the existing admin workspace at `/admin.html`. The current verified super-administrator gate is reused. Important: the interface never calls a delivery API, creates a database or writes to the repository. Browser drafts and per-channel approval are in memory only, are cleared on sign-out, and are not stored in localStorage. Save and reimport a workspace JSON file to resume work; approval and source checks must be repeated after import. Do not share private workspace files.

## Review a daily edition
1. Sign in as the super administrator and choose **Editorial Desk**.
2. Open the Daily news review Actions run and download/extract the `daily-news-review` artifact. Import its `editorial-desk.json`. This is the actual Editorial Engine packet; no preview artifacts are published.
3. Filter by desk, inspect each original source, select stories, and write original analysis. A headline, partnership, preprint or demo is not proof of sustained deployment. Background is labeled. Select one featured story. Add a President’s Perspective only if written/authorized by the president.
4. Approve the current edition. Any edit invalidates approval; source check and commentary authorization are required. Export the website release JSON and optionally the newsletter text. Create/review social drafts separately; generated text is editable. Social draft export never sends a message.
5. Save the working copy locally if needed. The preview is plain text, not a Resend delivery simulation. Subscriber reconciliation, sender, mailing address, unsubscribe and test delivery are separate gates.

## Publish an approved website edition
This step requires independent repository review and is deliberately not an in-browser GitHub credential integration.
- Send the exported `lv-editorial-release-YYYY-MM-DD.json` to the maintainer (or open a local clean branch based on current main).
- Run `python3 scripts/prepare_editorial_release.py /path/to/release.json` to validate without writes.
- On a fresh branch run the same command with `--prepare`. It writes only `news/briefs/` issue HTML, archive index, edition manifest and latest editor’s pick. Do not commit the private workspace or release input. Inspect the HTML and source links. One issue per date; no overwrite. Corrections require another PR.
- Open a normal reviewed PR with the generated public files. CI must pass, then merge and deploy using the established release process.
- The archive includes the original First Edition. The homepage shows the latest published pick only after an edition is committed and deployed. No email, social or scheduled publication is triggered.
- The script validates structure, dates, source link format, and escaping, not the truth of editorial statements or identity behind a downloaded approval flag. The GitHub review is the actual publication authorization boundary.
