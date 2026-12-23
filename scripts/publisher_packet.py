#!/usr/bin/env python3
"""Read-only final publication preflight and private draft package. Never sends."""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import sys

import newsletter_broadcast as broadcast
import newsletter_bridge as bridge
from prepare_editorial_release import issue_html
from verify_release import fetch

ORIGIN = "https://www.lvrobotics.org"
ROOT = Path(__file__).resolve().parents[1]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def live_issue(issue, commit, reader):
    require(re.fullmatch(r"[0-9a-f]{40}", commit), "full deployed commit required")
    marker, headers = reader(ORIGIN, "/release.json")
    require("application/json" in headers.get("Content-Type", "") and "no-cache" in headers.get("Cache-Control", ""), "invalid release marker headers")
    require(json.loads(marker) == {"schema": 1, "application": "lv-robotics", "commit": commit}, "website release mismatch")
    route = "/news/briefs/" + issue["date"] + ".html"
    body, headers = reader(ORIGIN, route)
    require("text/html" in headers.get("Content-Type", "") and body == issue_html(issue).encode("utf-8"), "live issue differs from reviewed edition")
    manifest, headers = reader(ORIGIN, "/news/briefs/editions.json")
    require("application/json" in headers.get("Content-Type", ""), "invalid archive manifest")
    i = next(i for i, story in enumerate(issue["stories"], 1) if story["url"] == issue["feature"])
    expected = {"date": issue["date"], "title": issue["title"], "headline": issue["stories"][i-1]["title"], "path": issue["date"] + ".html", "story": i}
    entries = json.loads(manifest)
    require(isinstance(entries, list) and [e for e in entries if e["date"] == issue["date"]] == [expected], "edition missing or mismatched in archive")
    return ORIGIN + route


def social_drafts(issue, url):
    """Produce review-only drafts; no social API calls."""
    headline = issue["title"]
    if issue["date"] == "2026-12-23" and headline == "CES 2027: Beyond the Robot Demo":
        linkedin = (
            "🤖 14 DAYS UNTIL CES 2027 | Beyond the Robot Demo\n\n"
            "The global robotics industry is coming to Las Vegas.\n\n"
            "Humanoid robots. Physical AI. Intelligent automation. Robots learning to perform increasingly complex tasks.\n\n"
            "But the most important question isn't how impressive a robot looks in a demonstration. "
            "It's whether that robot can reliably do useful work.\n\n"
            "At LV Robotics, we're exploring five critical questions:\n"
            "• Can robots perform reliably in real environments?\n"
            "• Can they recover from unexpected failures?\n"
            "• How much human intervention is required?\n"
            "• What is the economic return?\n"
            "• Can the technology scale commercially?\n\n"
            "Our CES Special Edition explores humanoid robotics, Physical AI research, commercial deployments "
            "and Southern Nevada's emerging robotics opportunities.\n\n"
            "CES 2027 | January 6–9 | Las Vegas\n\n"
            "Read our special edition: " + url + "\n"
            "Research: https://www.lvrobotics.org/research/robot-task-matching/\n"
            "Join the LV Robotics community: https://www.lvrobotics.org/\n\n"
            "#CES2027 #LVRobotics #PhysicalAI #Robotics #HumanoidRobots #Automation #LasVegas #RobotEconomics #Innovation\n"
        )
        x = (
            "🤖 14 days until #CES2027!\n\n"
            "Beyond the demo: Can robots do real work, recover from failures and create value?\n\n"
            "Read our CES Special Edition.\n\n"
            + url + "\n\n#Robotics #PhysicalAI #HumanoidRobots #LVRobotics #LasVegas\n"
        )
    else:
        linkedin = headline + "\n\nLV Robotics Weekly Brief: original editorial analysis, evidence labels and source links. In this edition:\n" + "\n".join("- " + s["title"] for s in issue["stories"]) + "\n\nRead the edition: " + url + "\n\n#Robotics #PhysicalAI #Automation #LVRobotics\n"
        x = "LV Robotics Weekly Brief: " + headline + "\nRead the edition: " + url + "\n#Robotics #PhysicalAI #LVRobotics\n"
    require(len(x) <= 280, "X draft too long; shorten edition title")
    return linkedin, x


def build(issue, consent, audience, receipt, delivery_id, provider_count, address, commit, operator_reviewed, reader=fetch, clock=None):
    clock = clock or (lambda: dt.datetime.now(dt.timezone.utc))
    # Rendering requires actual editorial approval. The local approval flag alone
    # is not sufficient: compare the independently reviewed public issue byte for byte.
    require(issue["approved"] is True, "editorial approval required")
    require(operator_reviewed is True, "owner review of sender, address, delivery and suppressions required")
    require(re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", delivery_id), "delivery identifier required")
    fingerprint = broadcast.digest(broadcast.payload(issue))
    require(receipt == {"state": "api_accepted_not_delivery_proof", "email_id": delivery_id, "sha256": fingerprint}, "receipt does not match the exact edition test")
    require(type(provider_count) is int and provider_count > 0, "positive provider recipient count required")
    require(0 <= (clock().date() - dt.date.fromisoformat(issue["date"])).days <= 7, "edition outside weekly release window")
    marketing = broadcast.render(issue, marketing=True, mailing_address=address)
    require(marketing.count(broadcast.UNSUBSCRIBE) == 1, "native unsubscribe missing or duplicated")
    # Check immediately before and after read-only network requests. No contact
    # addresses or sensitive local inputs are ever sent to the website.
    plan = bridge.reconcile(consent, audience, clock())
    for key in ("create", "add_existing", "remove_from_segment"):
        require(not plan[key], "audience requires manual reconciliation")
    require(len(plan["keep"]) == provider_count, "provider recipient count differs from reconciled consent")
    url = live_issue(issue, commit, reader)
    bridge.reconcile(consent, audience, clock())  # recheck freshness after live read
    marketing = marketing.replace('href="' + broadcast.ARCHIVE + '"', 'href="' + url + '"').replace("Explore the Weekly Brief archive", "Read this Weekly Brief edition")
    headline = issue["title"]
    linkedin, x = social_drafts(issue, url)
    files = {"newsletter.html": marketing, "linkedin-draft.txt": linkedin, "x-draft.txt": x}
    report = {
        "schema": 1, "state": "review_packet_only_not_send_authorization",
        "edition": headline, "date": issue["date"], "website": url, "release_commit": commit,
        "segment_id": bridge.SEGMENT, "sender": broadcast.SENDER,
        "subject": broadcast.subject(issue, marketing=True), "test_payload_sha256": fingerprint,
        "owner_attested_inbox_delivery_and_provider_checks": True,
        "eligible_recipients": provider_count, "suppressed": len(plan["suppressed"]),
        "prepared_at": clock().isoformat(),
        "draft_sha256": {name: sha(content) for name, content in files.items()},
        "newsletter_sent": False, "social_published": False,
        "requires_new_final_recipient_check_and_explicit_channel_approval": True,
    }
    return report, files


def private_json(path):
    path = path.resolve()
    require(not path.is_relative_to(ROOT), "private inputs must be outside repository")
    require(path.stat().st_size <= 5_000_000, "private input too large")
    return json.loads(path.read_text(encoding="utf-8"))


def write_packet(path, report, files):
    path = path.resolve()
    require(not path.is_relative_to(ROOT), "private output must be outside repository")
    path.mkdir(mode=0o700, exist_ok=False)
    for name, content in {**files, "review.json": json.dumps(report, indent=2) + "\n"}.items():
        fd = os.open(path / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(content)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("edition", type=Path)
    ap.add_argument("consent", type=Path)
    ap.add_argument("audience", type=Path)
    ap.add_argument("--commit", required=True)
    ap.add_argument("--delivered-test-id", required=True, help="owner-confirmed inbox delivery of this exact approved edition")
    ap.add_argument("--provider-count", type=int, required=True)
    ap.add_argument("--mailing-address", required=True)
    ap.add_argument("--owner-reviewed", action="store_true", help="attest sender, address, actual inbox delivery, provider suppression and draft audience checked")
    ap.add_argument("--output", type=Path, help="new private directory outside repo")
    args = ap.parse_args()
    try:
        require(not args.edition.resolve().is_relative_to(ROOT), "private approved input must be outside repository")
        issue = broadcast.load(args.edition)
        fingerprint = broadcast.digest(broadcast.payload(issue))
        receipt = private_json(Path.home() / ".lv-robotics-test-receipts" / (fingerprint + ".accepted.json"))
        report, files = build(issue, private_json(args.consent), private_json(args.audience), receipt, args.delivered_test_id, args.provider_count, args.mailing_address, args.commit, args.owner_reviewed)
        if args.output:
            write_packet(args.output, report, files)
        print(json.dumps(report, indent=2))
        return 0
    except (ValueError, KeyError, TypeError, OSError, AttributeError, StopIteration):
        # No raw payload, contact identity, address, or provider response in logs.
        print("Publisher stopped: review approval, exact test receipt, live release, audience freshness/reconciliation, provider count, valid address and private paths. No send attempted.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
