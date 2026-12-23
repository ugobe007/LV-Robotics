"""Offline, fail-closed reconciliation of owner-exported snapshots; never sends or writes to Resend."""
import argparse
import datetime as dt
import json
import os
import pathlib
import re
import sys

PROJECT = "ubanpswucfkdvixityoe"
SEGMENT = "defb6ebf-adc3-4b02-92f7-342e6ea17ff7"
MAX_AGE = dt.timedelta(minutes=30)


def fresh(value, now):
    stamp = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    if not dt.timedelta(seconds=-60) <= now - stamp <= MAX_AGE:
        raise ValueError("stale snapshot")


def email(value):
    if not isinstance(value, str) or len(value) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
        raise ValueError("invalid address")
    return value.strip().lower()


def reconcile(consent, audience, now=None):
    now = now or dt.datetime.now(dt.timezone.utc)
    if consent["project"] != PROJECT or audience["segment_id"] != SEGMENT or audience["segment_name"] != "LV Robotics Newsletter" or audience["complete"] is not True:
        raise ValueError("wrong target or incomplete audience")
    fresh(consent["generated_at"], now)
    fresh(audience["generated_at"], now)
    if not isinstance(consent["emails"], list) or not isinstance(audience["contacts"], list):
        raise ValueError("invalid snapshot shape")
    allowed = {email(e) for e in consent["emails"]}
    contacts = {}
    for row in audience["contacts"]:
        address = email(row["email"])
        if address in contacts or type(row["unsubscribed"]) is not bool or type(row["in_segment"]) is not bool:
            raise ValueError("duplicate or malformed contact")
        contacts[address] = row
    plan = {"create": [], "add_existing": [], "remove_from_segment": [], "suppressed": [], "keep": []}
    for address in sorted(allowed | contacts.keys()):
        contact = contacts.get(address)
        if address not in allowed:
            if contact["in_segment"]:
                plan["remove_from_segment"].append(address)
        elif contact is None:
            plan["create"].append(address)
        elif contact["unsubscribed"]:
            plan["suppressed"].append(address)
            if contact["in_segment"]:
                plan["remove_from_segment"].append(address)
        elif contact["in_segment"]:
            plan["keep"].append(address)
        else:
            plan["add_existing"].append(address)
    return plan


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("consent", type=pathlib.Path)
    ap.add_argument("audience", type=pathlib.Path)
    ap.add_argument("--private-plan", type=pathlib.Path, help="new file outside the repo; contains email addresses")
    args = ap.parse_args()
    try:
        plan = reconcile(json.loads(args.consent.read_text()), json.loads(args.audience.read_text()))
        if args.private_plan:
            path = args.private_plan.resolve()
            repo = pathlib.Path(__file__).resolve().parents[1]
            if path.is_relative_to(repo):
                raise ValueError("private plan must be outside repository")
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w") as handle:
                json.dump(plan, handle, indent=2)
        print(json.dumps({"mode": "preview_only", "segment_id": SEGMENT, "counts": {k: len(v) for k,v in plan.items()}, "ready_after_manual_reconciliation": not any(plan[k] for k in ("create","add_existing","remove_from_segment"))}, indent=2))
    except (KeyError, TypeError, ValueError, OSError, AttributeError):
        print("Reconciliation stopped: invalid, stale or inaccessible snapshot/plan.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
