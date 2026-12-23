import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import community_bridge as b

ROSTER = b"Member ID,Email,Name\n123,one@example.invalid,Fixture\n456,,Other\n"
class CommunityBridgeTest(unittest.TestCase):
    def test_summary_minimizes_data(self):
        _, s = b.preview(ROSTER)
        self.assertEqual((s["members"], s["unique_email_addresses"], s["without_email"]), (2,1,1))
        self.assertEqual(s["newsletter_enrolled"], 0)
        self.assertNotIn("one@", str(s))
    def test_reject_ambiguous_input(self):
        for raw in (b"Member ID,Email\n1,a@b.invalid\n1,\n", b"Member ID,Email\n1,a@b.invalid\n2,A@B.INVALID\n", b"Member ID,Email\n1,bad\n", b"Member ID,Email\n1,\n2\n", b"Member ID,Email,Email\n1,,\n", b"Member ID,Email\n"):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                b.preview(raw)
    def test_exact_authorization(self):
        _, s = b.preview(ROSTER)
        for digest, ref, phrase in (("wrong","record","DOCUMENTED NEWSLETTER CONSENT"),(s["sha256"],"","DOCUMENTED NEWSLETTER CONSENT"),(s["sha256"],"record","yes")):
            with self.assertRaises(ValueError):
                b.prepare(ROSTER,digest,ref,phrase)
        p=b.prepare(ROSTER,s["sha256"],"fixture reference","DOCUMENTED NEWSLETTER CONSENT")
        self.assertEqual(p["state"],"pending_suppression_and_database_review")
        self.assertNotIn("Name",str(p))
        self.assertEqual(p["members"][1]["email"],None)
    def test_private_no_overwrite(self):
        with tempfile.TemporaryDirectory() as folder:
            d=Path(folder)
            p=d/"private.json"
            b.write_private(p, {"test":1}, d/"repo")
            self.assertEqual(p.stat().st_mode & 0o777,0o600)
            with self.assertRaises(FileExistsError):
                b.write_private(p, {}, d/"repo")
            with self.assertRaises(ValueError):
                b.write_private(d/"inside.json",{},d)
            d.chmod(0o755)
            with self.assertRaises(ValueError):
                b.write_private(d/"insecure.json",{},d/"repo")

if __name__ == "__main__":
    unittest.main()
