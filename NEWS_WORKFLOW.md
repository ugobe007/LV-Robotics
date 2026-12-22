# LV Robotics editorial pipeline

## Daily collection
The independent collector uses seven publisher RSS sources (The Robot Report, IEEE Spectrum, MIT News, CMU Robotics Institute, Robotics & Automation News, NASA JPL, and arXiv Robotics — explicitly labeled preprints). It has no dependency on ReadyForRobots production, Supabase, credentials, AI inference or paid feeds. Each source has a 10-second request timeout and 2 MB cap. Redirects and published links must remain on configured publisher hosts. Only headlines, source, date, canonical URL, topic and a deterministic ID are retained. No copyrighted article content, images, summaries or full text are stored. Broad MIT and NASA JPL research headlines must contain an identifiable robotics signal in the headline or URL path; ambiguous items require separate editorial review. Items older than 14 days are excluded; exact normalized title and URL duplicates are suppressed. Per-publisher limits prevent one feed from crowding out others. Source health is retained separately. Failure or no eligible fresh items leaves the prior edition intact.

The news page serves the reviewed snapshot from nginx and makes its date and stale state explicit. Visitors can filter by topic or search headlines. A candidate is NOT published merely because collection ran.

## Review and publishing
Daily collection runs at 15:15 UTC (7:15 AM Pacific standard time, 8:15 AM Pacific daylight time) after this workflow is merged to the default branch. It writes a candidate and source-health report as an Actions artifact. The default is artifact-only review, with no repository writes: review the daily-news-review artifact and manually prepare an editorial PR when warranted. A candidate with no new canonical story URLs (including timestamp-only, source-health-only or headline punctuation changes) stays in the artifact. Only if the owner explicitly enables repository variable LV_NEWS_AUTO_PR_ENABLED=true AND permits Actions to create pull requests does the separate least-scope job propose one PR at a time when there are new story URLs. If a PR is already open, the newer candidate remains in the artifact. The GitHub setting also allows Actions to approve pull requests, so do not enable it without a separate owner decision. No workflow approves or merges editorial PRs. On a PR creation permission failure, review the candidate artifact; do not automatically retry or add credentials. The existing Fly.io deployment procedure remains unchanged. An editor reviews the feed PR and separately approves merge/deployment. Never treat a feed refresh as a deployment.

## Weekly edition
On Mondays (and manually via workflow dispatch), the pipeline writes a seven-day newsletter draft, a LinkedIn draft and X draft posts **only from the previously reviewed, committed feed**. The daily candidate stays separate even when collection succeeds. The `editorial-review.json` artifact records the reviewed feed SHA-256, publisher coverage, story URLs and an approval checklist; it is not evidence of editorial approval. Missing or empty reviewed editions are held, never sent. Each contains original-publisher headlines and links only. Editors verify source articles, add original analysis in their own words, confirm consent and distribution channels, and approve the content before manually sending or posting. If all sources fail on a weekly run, drafts can still be prepared from the previously reviewed feed using the same seven-day cutoff; they are labeled as fallback and the published feed is not changed. If that feed has no eligible stories, the draft explicitly says not to send. Do not send empty editions. No newsletter credentials or social tokens are requested or stored. No automated public posting or sending occurs.

## Initial launch
Review the candidate and screenshots on the CES cleanup PR; the first published feed can be committed into that PR after source validation. The first candidate contains six selected publisher-linked headlines from the successful December 21, 2026 collector run; review before publication. The site must be separately deployed for a reviewed snapshot to go live.

## Manual local preview
`python3 scripts/refresh_robotics_news.py --reviewed-only --output news-preview` (offline draft generation; no collection or publishing)

`python3 scripts/refresh_robotics_news.py --weekly --output news-preview` (candidate collection plus separate reviewed drafts)

The script intentionally uses only public RSS and the Python standard library; test fixtures are synthetic and not public records. Run `python3 tests/test_news.py` and `python3 tests/test_research_pages.py`.


## THE NEWSROOM — Resend (not Mailchimp)
The Monday collector and manual weekly dispatch now include an email-compatible `resend-broadcast.html` draft, plus the existing Markdown newsletter, LinkedIn copy, X drafts, and review manifest. The HTML contains escaped publisher metadata, real publisher links, an original-analysis placeholder, and Resend's unsubscribe variable. It is held entirely when there are no eligible reviewed articles. The manifest exposes the proposed subject and explicitly states `send: false`. No API key, contact data, sender, segment ID, API call, or send capability is present in CI. The editorial artifacts are not copied into the website.

One-time owner setup (separate from merge):
1. In Resend, confirm account-wide marketing contact usage and current plan. Make an LV Robotics-specific segment of explicitly opted-in subscribers. Do not add the Meetup roster or auth users by default; honor any existing unsubscribe/suppression. Do not modify the existing ReadyForRobots authentication SMTP key or sender.
2. Confirm a verified newsletter sender and an authorized physical mailing address. Prefer an LV Robotics sending domain when DNS access is restored; no new domain changes in this PR.
3. In GitHub Actions > Daily robotics news review, use Run workflow on main with weekly enabled. Download daily-news-review. If `hold_no_stories`, do not import/send. Review the manifest, source links, and add accurate original commentary.
4. In Resend > Broadcasts create a draft using the code editor and paste the HTML. Set the subject from the manifest, select only the approved segment, fill in the mailing address, remove the draft notice only after approval, and check the native unsubscribe link in preview/test. Do not send without explicit owner approval. Alternatively use the visual editor with the text draft and native unsubscribe component. No automatic remote draft creation is configured.
5. Review LinkedIn and X separately, then copy approved text manually into each platform. Do not post the DRAFT marker. Keep the final review record in private editorial storage, not public news feed.

References: https://resend.com/docs/api-reference/broadcasts/create-broadcast and https://resend.com/guides/email/send-newsletter-from-your-own-domain

The website does not claim newsletter signup is available yet. A separate consented subscription path, live Resend segment setup and delivery/unsubscribe test are subsequent activation steps.


## THE EDITORIAL ENGINE
The existing daily schedule builds an additional offline **Editorial Desk** packet in the same review artifact. No second cron, AI inference call, API key or new service is introduced.

- `editorial-desk.json`: digest of committed/reviewed feed, candidate feed and manual notes, six editorial desks, coverage gaps and evidence questions. Candidate headlines are tracked independently; they are never added to the weekly reviewed list.
- `editorial-desk.md`: editor-facing packet with headlines, dates, links, evidence hints and section-specific questions.
- `editorial-weekly-draft.md` and `editorial-social-drafts.json`: separate proposed original commentary from manual source notes. These are **not approved** and not imported into the older headline-only Resend draft. Notes older than seven calendar days are clearly marked background and notes older than 30 days expire.
- `editorial/source-notes.json`: initial manually sourced observations. Update by review PR; verify the exact link, date, evidence level and claims. New domains require a code-reviewed allowlist addition. Do not paste publisher bodies or private contacts. No generated/attributed president quotes.
- The arXiv RSS date is feed metadata, not proof of peer-reviewed publication. Label as preprint. A title that mentions deployment is not independent proof of production; source types and evidence hints are questions for verification, not automated verdicts.
- A weekly digest selects at most two headlines per publisher, and the daily collector caps individual sources. Missing categories stay empty rather than inventing news.
- No automated publishing or Resend sends; keep the existing optional candidate PR flag unchanged. The new outputs never go into public website directories. Approval of the newsletter, audience, sender, address and unsubscribe is independent of code review.

Offline preview: `python3 scripts/editorial_engine.py --output news-preview`. Include `--candidate news-preview/feed.json` after a live collection to compare intake. Run `python3 tests/test_editorial_engine.py` plus the existing news tests. The source-note file contains five actual December 2026 links, but the original commentary is proposed editorial analysis for Bob's review.
