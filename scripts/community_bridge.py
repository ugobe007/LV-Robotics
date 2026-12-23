"""Private, offline Meetup intake. Never enrolls, sends, or uses network APIs."""
import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sys

PROJECT = "ubanpswucfkdvixityoe"
SCOPE = "lv-robotics-recurring-newsletter-outside-meetup"
REQUIRED = {"Member ID", "Email"}
MAX_BYTES = 10_000_000

def read_roster(raw):
    if len(raw) > MAX_BYTES:
        raise ValueError("file too large")
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)
    if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames) or not REQUIRED <= set(reader.fieldnames):
        raise ValueError("invalid CSV headers")
    members, emails = {}, set()
    for row in reader:
        if None in row or any(v is None for v in row.values()):
            raise ValueError("invalid row width")
        member_id = row["Member ID"].strip()
        address = row["Email"].strip().lower()
        if not re.fullmatch(r"[0-9]{1,32}", member_id) or member_id in members:
            raise ValueError("invalid or duplicate member ID")
        if address:
            if len(address) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", address) or address in emails:
                raise ValueError("invalid or duplicate email")
            emails.add(address)
        members[member_id] = address or None
    if not members:
        raise ValueError("empty roster")
    return members

def preview(raw):
    members = read_roster(raw)
    count = sum(v is not None for v in members.values())
    return members, {"mode": "offline_preview", "project": PROJECT,
        "sha256": hashlib.sha256(raw).hexdigest(), "members": len(members),
        "unique_email_addresses": count, "without_email": len(members)-count,
        "newsletter_enrolled": 0, "network_requests": 0}

def write_private(path, value, repo):
    path = path.resolve()
    if path.is_relative_to(repo.resolve()) or path.parent.stat().st_mode & 0o077:
        raise ValueError("use a private directory outside the checkout")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        json.dump(value, handle, indent=2)

def prepare(raw, expected, reference, confirmed):
    members, summary = preview(raw)
    if expected != summary["sha256"] or confirmed != "DOCUMENTED NEWSLETTER CONSENT":
        raise ValueError("exact roster not authorized")
    if not reference.strip() or len(reference) > 200:
        raise ValueError("documented evidence reference required")
    return {"schema": 1, "project": PROJECT, "source": "meetup",
        "scope": SCOPE, "source_sha256": expected,
        "owner_reviewed_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "evidence_reference": reference.strip(),
        "state": "pending_suppression_and_database_review",
        "members": [{"member_id": k, "email": v} for k,v in sorted(members.items())]}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--private-intake", type=Path)
    parser.add_argument("--confirm-sha")
    args = parser.parse_args()
    try:
        repo = Path(__file__).resolve().parents[1]
        source = args.csv.resolve()
        if source.is_relative_to(repo):
            raise ValueError("keep member export outside checkout")
        if source.stat().st_size > MAX_BYTES:
            raise ValueError("file too large")
        raw = source.read_bytes()
        _, summary = preview(raw)
        if args.private_intake:
            if args.confirm_sha != summary["sha256"]:
                raise ValueError("hash mismatch")
            print("Confirm documented recurring newsletter permission for this exact export.")
            reference = input("Private consent evidence reference (not an email address): ")
            confirmation = input("Type DOCUMENTED NEWSLETTER CONSENT: ")
            packet = prepare(raw, args.confirm_sha, reference, confirmation)
            write_private(args.private_intake, packet, repo)
            summary["mode"] = "private_intake_prepared"
        elif args.confirm_sha:
            raise ValueError("confirmation requires private intake path")
        print(json.dumps(summary, indent=2))
    except (OSError, ValueError, UnicodeError, csv.Error, EOFError):
        print("Intake stopped: invalid source, authorization or private destination.", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
