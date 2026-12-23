import copy
import datetime as dt
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import publisher_packet as p
import newsletter_broadcast as b
from prepare_editorial_release import issue_html


class Publisher(unittest.TestCase):
    def setUp(self):
        self.issue = b.load(Path(__file__).resolve().parents[1] / "editorial/broadcasts/ces-preview-reviewed-sources.json")
        self.issue["approved"] = True
        self.now = dt.datetime(2026, 12, 22, 22, tzinfo=dt.timezone.utc)
        self.commit = "a" * 40
        self.consent = {"project": p.bridge.PROJECT, "generated_at": self.now.isoformat(), "emails": ["fixture@example.invalid"]}
        self.audience = {"segment_id": p.bridge.SEGMENT, "segment_name": "LV Robotics Newsletter", "generated_at": self.now.isoformat(), "complete": True, "contacts": [{"email": "fixture@example.invalid", "unsubscribed": False, "in_segment": True}]}
        self.receipt = {"state": "api_accepted_not_delivery_proof", "email_id": "test-fixture", "sha256": b.digest(b.payload(self.issue))}
        self.reader = Mock(side_effect=self.read)
        self.args = dict(issue=self.issue, consent=self.consent, audience=self.audience, receipt=self.receipt, delivery_id="test-fixture", provider_count=1, address="LV Office, 100 Example Street, Las Vegas, NV", commit=self.commit, operator_reviewed=True, reader=self.reader, clock=lambda: self.now)

    def read(self, origin, route):
        self.assertEqual(origin, p.ORIGIN)
        if route == "/release.json":
            return json.dumps({"schema":1,"application":"lv-robotics","commit":self.commit}).encode(), {"Content-Type":"application/json","Cache-Control":"no-cache"}
        if route == "/news/briefs/editions.json":
            return json.dumps([{"date":self.issue["date"],"title":self.issue["title"],"headline":self.issue["stories"][0]["title"],"path":self.issue["date"]+".html","story":1}]).encode(), {"Content-Type":"application/json"}
        self.assertEqual(route, "/news/briefs/2026-12-22.html")
        return issue_html(self.issue).encode(), {"Content-Type":"text/html"}

    def test_ready_packet_not_authorization(self):
        report, files = p.build(**self.args)
        self.assertEqual(self.reader.call_count, 3)
        self.assertFalse(report["newsletter_sent"])
        self.assertFalse(report["social_published"])
        self.assertTrue(report["requires_new_final_recipient_check_and_explicit_channel_approval"])
        self.assertNotIn("fixture@example.invalid", json.dumps([report, files]))
        self.assertEqual(files["newsletter.html"].count(b.UNSUBSCRIBE), 1)
        self.assertNotIn("INTERNAL TEST", files["newsletter.html"])
        for content in files.values():
            self.assertIn(report["website"], content)
        for name, value in files.items():
            self.assertEqual(report["draft_sha256"][name], p.sha(value))

    def test_ces_public_edition_and_social_copy(self):
        root = Path(__file__).resolve().parents[1]
        source = json.loads((root / "editorial/broadcasts/ces-special-edition-source.json").read_text())
        self.assertFalse(source["approved"])
        self.assertEqual(len(source["stories"]), 8)
        self.assertIn("Robert Christopher", source["perspective"])
        self.assertEqual(source["feature"], source["stories"][0]["url"])
        self.assertIn("robotics-sample-itinerary-for-ces-2027", source["feature"])
        self.assertTrue(any("agilityrobotics.com" in n["url"] and n["background"] for n in source["stories"]))
        self.assertTrue(any("arstechnica.com" in n["url"] and "not independently verified" in n["evidence"] for n in source["stories"]))
        manifest = json.loads((root / "news/briefs/editions.json").read_text())
        self.assertEqual(manifest, [{"date": source["date"], "title": source["title"], "headline": source["stories"][0]["title"], "path": source["date"] + ".html", "story": 1}])
        featured = json.loads((root / "news/briefs/featured.json").read_text())
        self.assertEqual(featured["title"], source["stories"][0]["title"])
        self.assertIn(source["stories"][0]["title"], (root / "news/briefs/index.html").read_text())
        self.assertEqual((root / "news/briefs/2026-12-23.html").read_text(), issue_html(source))
        url = p.ORIGIN + "/news/briefs/2026-12-23.html"
        linkedin, x = p.social_drafts(source, url)
        review = (root / "editorial/broadcasts/ces-special-edition-social-review.md").read_text()
        for draft in (linkedin, x):
            self.assertIn(draft, review)
            self.assertIn(url, draft)
            for tag in ("#CES2027", "#Robotics", "#PhysicalAI", "#LVRobotics"):
                self.assertIn(tag, draft)
        self.assertLessEqual(len(x), 280)
        self.assertIn("https://www.lvrobotics.org/research/robot-task-matching/", linkedin)
        self.assertIn("2026-12-23.html", (root / "news/briefs/index.html").read_text())
        self.assertIn("The First Edition", (root / "news/briefs/index.html").read_text())
        self.assertEqual(json.loads((root / "news/briefs/featured.json").read_text())["path"], "2026-12-23.html#story-1")
        with self.assertRaises(ValueError):
            b.render(source, marketing=True, mailing_address="LV Office, 100 Example Street, Las Vegas, NV")

    def test_reject_before_live(self):
        for field, value in [("operator_reviewed", False),("provider_count", 0),("provider_count", 2),("delivery_id","wrong"),("address","placeholder"),("receipt",{})]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                p.build(**{**self.args, field:value})
        self.reader.assert_not_called()

    def test_changed_edition_rejects_test_receipt(self):
        edited=copy.deepcopy(self.issue); edited["stories"][0]["analysis"] += " Edited."
        with self.assertRaises(ValueError): p.build(**{**self.args,"issue":edited})
        self.reader.assert_not_called()

    def test_unapproved_rejects(self):
        self.issue["approved"] = False
        with self.assertRaises(ValueError): p.build(**self.args)
        self.reader.assert_not_called()

    def test_stale_or_suppressed_or_incomplete_rejects(self):
        for change in ("stale","suppressed","incomplete","empty"):
            audience=copy.deepcopy(self.audience); consent=copy.deepcopy(self.consent)
            if change=="stale": consent["generated_at"] = (self.now-dt.timedelta(minutes=31)).isoformat()
            if change=="suppressed": audience["contacts"][0]["unsubscribed"]=True
            if change=="incomplete": audience["complete"]=False
            if change=="empty": consent["emails"]=[]
            with self.subTest(change=change), self.assertRaises(ValueError):
                p.build(**{**self.args,"audience":audience,"consent":consent})
        self.reader.assert_not_called()

    def test_wrong_commit_or_live_content_or_manifest(self):
        with self.assertRaises(ValueError): p.build(**{**self.args,"commit":"b"*40})
        for target in ("/news/briefs/2026-12-22.html","/news/briefs/editions.json"):
            def altered(origin, route):
                return (b"[]", {"Content-Type":"application/json"}) if route==target else self.read(origin,route)
            with self.assertRaises(ValueError): p.build(**{**self.args,"reader":altered})

    def test_freshness_after_network(self):
        ticks = iter([self.now,self.now,self.now+dt.timedelta(minutes=31)])
        with self.assertRaises(ValueError): p.build(**{**self.args,"clock":lambda:next(ticks)})

    def test_private_no_overwrite(self):
        report, files = p.build(**self.args)
        with tempfile.TemporaryDirectory() as d:
            dest=Path(d)/"packet"; p.write_packet(dest,report,files)
            self.assertEqual(dest.stat().st_mode & 0o777,0o700)
            self.assertEqual((dest/"newsletter.html").stat().st_mode & 0o777,0o600)
            with self.assertRaises(FileExistsError): p.write_packet(dest,report,files)
        with self.assertRaises(ValueError): p.write_packet(p.ROOT/"never-created",report,files)

if __name__ == "__main__":
    unittest.main()
