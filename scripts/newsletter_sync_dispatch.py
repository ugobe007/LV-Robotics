"""Fixed endpoint, aggregate responses only, no retries or subscriber identities."""
import json
import os
import re
import sys
import urllib.error
import urllib.request

URL = "https://ubanpswucfkdvixityoe.supabase.co/functions/v1/newsletter-sync"
KEYS = ("create", "add", "remove", "keep", "suppressed")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(method, mode, jwt=None, token=None):
    headers = {"x-newsletter-sync-mode": mode}
    if jwt:
        headers["Authorization"] = "Bearer " + jwt
    if token is not None:
        headers["x-newsletter-sync-token"] = token
    req = urllib.request.Request(URL, data=b"" if method == "POST" else None,
                                 method=method, headers=headers)
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=110) as r:
            return r.status, json.loads(r.read(4096))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read(4096))


def security_preflight(jwt, token, call=request):
    wrong = ("0" if token[0] != "0" else "1") + token[1:]
    checks = [
        ("gateway_no_jwt", "POST", "preview", None, None, 401, "UNAUTHORIZED_NO_AUTH_HEADER"),
        ("method_get", "GET", "preview", jwt, token, 405, "post_required"),
        ("token_missing", "POST", "preview", jwt, None, 403, "forbidden"),
        ("token_wrong", "POST", "preview", jwt, wrong, 403, "forbidden"),
        ("mode_invalid", "POST", "invalid", jwt, token, 400, "invalid_mode"),
        # A dedicated no-write mode exercises the shared state guard. Even with
        # an enabled switch, this request cannot reach the reconciliation code.
        ("apply_disabled", "POST", "preflight", jwt, token, 403, "apply_disabled"),
    ]
    for name, method, mode, gateway, invocation, status, code in checks:
        actual, result = call(method, mode, gateway, invocation)
        if actual != status or result.get("code") != code:
            print("FAIL " + name, file=sys.stderr)
            return 1
        print("PASS " + name)
    return 0


def main():
    mode = os.environ.get("NEWSLETTER_MODE", "preview")
    if mode not in ("preview", "apply", "first", "preflight"):
        return 1
    try:
        jwt, token = os.environ["NEWSLETTER_GATEWAY_JWT"], os.environ["NEWSLETTER_TOKEN"]
        if not jwt or not re.fullmatch(r"[a-f0-9]{64}", token):
            return 1
        if mode == "preflight":
            return security_preflight(jwt, token)
        status, result = request("POST", mode, jwt, token)
        if status != 200 or result.get("ok") is not True or result.get("mode") != mode:
            return 1
        counts = result["counts"]
        if set(counts) != set(KEYS) or any(type(counts[k]) is not int or counts[k] < 0 for k in KEYS):
            return 1
        if mode == "first" and (counts != dict(create=0, add=0, remove=0, keep=1, suppressed=0)
                                or result.get("changed") != dict(created=1, added=1, removed=0)):
            return 1
        print(json.dumps({"mode": mode, "counts": {k: counts[k] for k in KEYS}}))
        return 0 if mode == "preview" or not any(counts[k] for k in ("create", "add", "remove")) else 1
    except Exception:
        print("Newsletter sync incomplete; inspect configuration and reconcile before broadcast.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
