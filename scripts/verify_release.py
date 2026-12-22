#!/usr/bin/env python3
"""Read-only release verification; no deployment or data writes."""
import argparse
import json
import re
import sys
import urllib.error
import urllib.request
from urllib.parse import urlsplit

PRODUCTION = ("https://lv-robotics.fly.dev", "https://www.lvrobotics.org", "https://lvrobotics.org")
ROUTES = {"/": "Latest robotics headlines", "/members.html": "Request an affiliation letter", "/news/": "Robotics", "/research/": "Research"}
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def fetch(origin, path):
    url = origin + path
    opener = urllib.request.build_opener(NoRedirect())
    for _ in range(3):
        try:
            with opener.open(urllib.request.Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "LV-Robotics-Release-Check/1"}), timeout=15) as response:
                body = response.read(2_000_001)
                if response.status != 200 or len(body) > 2_000_000:
                    raise ValueError("Unexpected HTTP status or response size")
                return body, response.headers
        except urllib.error.HTTPError as exc:
            if exc.code not in (301,302,307,308):
                raise
            # Only allow the known apex-to-www canonical redirect, preserving route.
            location = exc.headers.get("Location")
            if url != "https://lvrobotics.org" + path or location != "https://www.lvrobotics.org" + path:
                raise ValueError("Unexpected redirect") from exc
            url = location
    raise ValueError("Too many redirects")

def verify(origin, expected, reader=fetch):
    data, headers = reader(origin, "/release.json")
    if "application/json" not in headers.get("Content-Type",""):
        raise ValueError("Release marker is not JSON")
    if "no-cache" not in headers.get("Cache-Control",""):
        raise ValueError("Release marker is not revalidated")
    marker = json.loads(data)
    if marker != {"schema": 1, "application": "lv-robotics", "commit": expected}:
        raise ValueError("Release marker does not match requested commit")
    for path, token in ROUTES.items():
        body, headers = reader(origin, path)
        if "text/html" not in headers.get("Content-Type","") or token not in body.decode("utf-8"):
            raise ValueError(f"Missing expected page content: {path}")
    return True

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--commit", required=True)
    p.add_argument("--local", action="store_true", help="Only verify local Nginx CI instance")
    a=p.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}",a.commit):
        p.error("Expected a full Git commit SHA")
    ok=True
    for origin in ("http://127.0.0.1:8080",) if a.local else PRODUCTION:
        try:
            verify(origin,a.commit)
            print(f"PASS {origin}: {a.commit}")
        except Exception as exc:
            print(f"FAIL {origin}: {exc}",file=sys.stderr)
            ok=False
    return 0 if ok else 1
if __name__ == "__main__":
    sys.exit(main())
