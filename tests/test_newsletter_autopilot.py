import contextlib
import io
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import newsletter_sync_dispatch as dispatch


class PreflightTests(unittest.TestCase):
    def test_exact_requests_and_codes(self):
        responses = [(401, "UNAUTHORIZED_NO_AUTH_HEADER"), (405, "post_required"),
                     (403, "forbidden"), (403, "forbidden"), (400, "invalid_mode"),
                     (403, "apply_disabled")]
        calls = []
        token = "a" * 64
        def call(*args):
            calls.append(args)
            status, code = responses[len(calls) - 1]
            return status, {"code": code}
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(dispatch.security_preflight("jwt", token, call), 0)
        self.assertEqual(len(calls), 6)
        self.assertEqual(calls[0], ("POST", "preview", None, None))
        self.assertEqual(calls[1][0], "GET")
        self.assertIsNone(calls[2][-1])
        self.assertNotEqual(calls[3][-1], token)
        self.assertEqual(calls[-1][1], "preflight")
        self.assertNotIn("apply", [c[1] for c in calls])
        self.assertNotIn("first", [c[1] for c in calls])

    def test_fails_closed_when_write_state_enabled(self):
        responses = iter([(401, "UNAUTHORIZED_NO_AUTH_HEADER"), (405, "post_required"),
                          (403, "forbidden"), (403, "forbidden"), (400, "invalid_mode"),
                          (409, "writes_not_disabled")])
        def call(*args):
            status, code = next(responses)
            return status, {"code": code}
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(dispatch.security_preflight("jwt", "a" * 64, call), 1)

    def test_first_result_requires_exact_count_and_writes(self):
        result = {"ok": True, "mode": "first",
                  "counts": {"create": 0, "add": 0, "remove": 0, "keep": 1, "suppressed": 0},
                  "changed": {"created": 1, "added": 1, "removed": 0}}
        env={"NEWSLETTER_MODE":"first","NEWSLETTER_GATEWAY_JWT":"jwt","NEWSLETTER_TOKEN":"a"*64}
        with patch.dict(os.environ, env), patch.object(dispatch, "request", return_value=(200,result)), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(dispatch.main(),0)
            result["changed"]["removed"]=1
            self.assertEqual(dispatch.main(),1)


if __name__ == "__main__":
    unittest.main()
