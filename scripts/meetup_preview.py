"""Invoke only the production Meetup preview, never its apply endpoint."""
import base64
import json
import os
import re
import sys
import urllib.request
import urllib.error

PROJECT = "ubanpswucfkdvixityoe"
URL = f"https://{PROJECT}.supabase.co/functions/v1/meetup-sync?mode=preview"
REASONS = {
    "cancelled", "tentative", "existing_event_changed",
    "possible_manual_duplicate", "missing_from_upcoming_feed",
}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def preview(env, opener):
    token = env.get("MEETUP_SYNC_TOKEN", "")
    anon = env.get("MEETUP_GATEWAY_ANON_JWT", "")
    if not re.fullmatch(r"[a-f0-9]{64}", token):
        raise ValueError("missing_or_invalid_sync_token")
    try:
        parts = anon.split(".")
        if len(parts) != 3:
            raise ValueError()
        claims = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
        if claims.get("role") != "anon" or claims.get("ref") != PROJECT:
            raise ValueError()
    except Exception:
        raise ValueError("invalid_project_anon_jwt") from None
    request = urllib.request.Request(URL, data=b"{}", method="POST", headers={
        "Authorization": "Bearer " + anon,
        "apikey": anon,
        "x-meetup-sync-token": token,
        "Content-Type": "application/json",
    })
    try:
        with opener.open(request, timeout=55) as response:
            if response.status != 200:
                raise ValueError("preview_http_failure")
            raw = response.read(65537)
    except urllib.error.HTTPError as err:
        raise ValueError(f"preview_http_{err.code}") from None
    if len(raw) > 65536:
        raise ValueError("preview_response_too_large")
    try:
        value = json.loads(raw)
        if not isinstance(value, dict) or value.get("ok") is not True or value.get("mode") != "preview":
            raise ValueError()
        result = {key: value[key] for key in ("feed", "eligible", "inserted", "unchanged")}
        if any(type(n) is not int or n < 0 for n in result.values()) or result["inserted"] != 0:
            raise ValueError()
        review = value["review"]
        if not isinstance(review, list) or len(review) > 1100:
            raise ValueError()
        safe_review = []
        for item in review:
            if not re.fullmatch(r"[0-9]{1,20}", item["id"]) or item["reason"] not in REASONS:
                raise ValueError()
            safe_review.append({"id": item["id"], "reason": item["reason"]})
        return {"ok": True, "mode": "preview", **result, "review": safe_review}
    except Exception:
        raise ValueError("invalid_preview_response") from None

def main():
    try:
        result = preview(os.environ, urllib.request.build_opener(NoRedirect))
    except ValueError as err:
        # Only fixed locally generated messages; never log headers/provider bodies.
        print(f"FAIL: {err}", file=sys.stderr)
        return 1
    except Exception:
        print("FAIL: preview_network_or_runtime_error", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    if result["review"]:
        print("::warning::Meetup events require manual review.")
    if result["eligible"]:
        print("::notice::New Meetup events available; review before apply.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
