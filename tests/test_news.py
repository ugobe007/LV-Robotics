import datetime as dt
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("news",ROOT/"scripts/refresh_robotics_news.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
now=dt.datetime(2026,12,21,tzinfo=dt.timezone.utc)
source=m.SOURCES[0]
class NewsTests(unittest.TestCase):
    def test_rss_metadata_only_date_and_domain(self):
        feed=b'''<rss><channel>
        <item><title>Humanoid robot &amp; factory</title><link>https://www.therobotreport.com/story/?utm_source=x</link><pubDate>Sun, 20 Dec 2026 12:00:00 GMT</pubDate><description>DO NOT COPY</description></item>
        <item><title>bad publisher</title><link>https://example.com/evil</link><pubDate>Sun, 20 Dec 2026 12:00:00 GMT</pubDate></item>
        <item><title>expired story</title><link>https://www.therobotreport.com/old</link><pubDate>Sun, 1 Nov 2026 12:00:00 GMT</pubDate></item>
        <item><title>future story</title><link>https://www.therobotreport.com/future</link><pubDate>Sun, 27 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>'''
        records=m.parse_feed(feed,source,now);self.assertEqual(len(records),1)
        self.assertEqual(records[0]["url"],"https://www.therobotreport.com/story/")
        self.assertEqual(records[0]["topic"],"Humanoids")
        self.assertNotIn("DO NOT COPY",json.dumps(records))
        self.assertEqual(len(m.dedupe(records+records)),1)
    def test_atom_and_safe_urls(self):
        feed=b'<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Robot learning</title><link href="https://www.therobotreport.com/robotics"/><published>2026-12-20T12:00:00Z</published></entry></feed>'
        self.assertEqual(m.parse_feed(feed,source,now)[0]["topic"],"Physical AI")
        self.assertIsNone(m.canonical("https://www.therobotreport.com.evil.test/a",source[2]))
        self.assertIsNone(m.canonical("https://evil@www.therobotreport.com/a",source[2]))
        with self.assertRaises(ValueError):m.parse_feed(b'<!DOCTYPE rss><rss/>',source,now)
    def test_weekly_drafts(self):
        a={"title":"A very long headline "*16,"source":source[0],"url":"https://www.therobotreport.com/story","published_at":"2026-12-20T12:00:00Z"}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);m.drafts({"articles":[a]},p,now)
            self.assertIn("EDITORIAL DRAFT",(p/"newsletter-draft.md").read_text())
            self.assertIn("DRAFT",(p/"linkedin-draft.txt").read_text())
            x=json.loads((p/"x-drafts.json").read_text());self.assertEqual(x["status"],"review_required")
            self.assertLessEqual(len(x["posts"][0].rsplit(" ",1)[0])+24,280)
    def test_resend_broadcast_review_only(self):
        article={"title":"Robot & <script>alert(1)</script>","source":source[0],"url":"https://www.therobotreport.com/story","published_at":"2026-12-20T12:00:00Z"}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            m.drafts({"articles":[article]},p,now)
            body=(p/"resend-broadcast.html").read_text()
            self.assertIn("{{{RESEND_UNSUBSCRIBE_URL}}}",body)
            self.assertIn("EDITORIAL DRAFT",body)
            self.assertIn("valid organizational mailing address",body)
            self.assertIn("&lt;script&gt;",body)
            self.assertNotIn("<script>",body)
            manifest=json.loads((p/"editorial-review.json").read_text())
            self.assertFalse(manifest["resend"]["send"])
            self.assertTrue(manifest["resend"]["requires_manual_import"])
            self.assertNotIn("segment_id",manifest["resend"])
            m.drafts({"articles":[]},p,now)
            self.assertFalse((p/"resend-broadcast.html").exists())
            self.assertIsNone(json.loads((p/"editorial-review.json").read_text())["resend"])
    def test_resend_rejects_unapproved_publisher(self):
        article={"title":"Bad link","source":source[0],"url":"https://example.test/","published_at":"2026-12-20T12:00:00Z"}
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError):
                m.resend_preview([article],Path(d),now)
    def test_public_nav_and_routing(self):
        for f in ["index.html","about.html","contact.html","community.html","sponsorship.html","membership.html","robots.html","vision.html","event.html","hackathon.html"]:
            content=(ROOT/f).read_text()
            self.assertIn('href="news/"',content,f)
            self.assertIn('href="research/"',content,f)
            self.assertNotIn("555-0123",content,f)
            self.assertNotIn("admin.html",content,f)
        self.assertIn("COPY news/",(ROOT/"Dockerfile").read_text())
        self.assertIn("location ^~ /news/",(ROOT/"nginx.conf").read_text())
        self.assertIn("feed.json",(ROOT/"js/news.js").read_text())
    def test_preserve_on_failure(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            with patch.object(m,"download",side_effect=ValueError("failure")):
                self.assertEqual(m.collect(ROOT/"news/feed.json",p),2)
            self.assertFalse((p/"feed.json").exists())
    def test_broad_research_source_requires_robotics_signal(self):
        mit=m.SOURCES[2]
        self.assertFalse(m.relevant("Growing buildings out of seaweed","https://news.mit.edu/2026/seaweed",mit))
        self.assertFalse(m.relevant("No GPS? No problem.","https://news.mit.edu/2026/no-gps-no-problem",mit))
        self.assertTrue(m.relevant("A new way to learn","https://news.mit.edu/2026/robot-learning",mit))
        self.assertTrue(m.relevant("Autonomous robots in factories","https://news.mit.edu/2026/robots",mit))
    def test_weekly_drafts_survive_source_outage_without_publishing(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            prior=p/"prior.json"
            prior.write_text(json.dumps({"articles":[{"title":"Robot learning","source":source[0],"url":"https://www.therobotreport.com/story","published_at":m.iso(dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=1))}]}))
            out=p/"preview"
            with patch.object(m,"download",side_effect=ValueError("failure")):
                self.assertEqual(m.collect(prior,out,weekly=True),2)
            self.assertFalse((out/"feed.json").exists())
            self.assertIn("previous reviewed feed",(out/"newsletter-draft.md").read_text())
            self.assertIn("Robot learning",(out/"newsletter-draft.md").read_text())
            self.assertTrue(json.loads((out/"x-drafts.json").read_text())["posts"])
    def test_weekly_drafts_exclude_unreviewed_candidates(self):
        from unittest.mock import patch
        import hashlib
        date=m.iso(dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=1))
        prior_article={"title":"Approved robot learning","source":source[0],"url":"https://www.therobotreport.com/approved","published_at":date}
        candidate={"id":"new","title":"New robot deployment candidate","source":source[0],"url":"https://www.therobotreport.com/candidate","published_at":date,"topic":"Robotics industry"}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);prior=p/"prior.json";prior.write_text(json.dumps({"articles":[prior_article]}));out=p/"preview"
            with patch.object(m,"download",return_value=b"fixture"),patch.object(m,"parse_feed",return_value=[candidate]):
                self.assertEqual(m.collect(prior,out,weekly=True),0)
            self.assertIn("candidate",(out/"feed.json").read_text())
            self.assertNotIn("New robot deployment candidate",(out/"newsletter-draft.md").read_text())
            manifest=json.loads((out/"editorial-review.json").read_text())
            self.assertEqual(manifest["article_count"],1)
            self.assertEqual(manifest["reviewed_feed_sha256"],hashlib.sha256(prior.read_bytes()).hexdigest())
            self.assertFalse(manifest["sent"]);self.assertFalse(manifest["posted"])
    def test_empty_reviewed_edition_holds(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);m.reviewed_drafts(p/"missing.json",p/"preview",now)
            manifest=json.loads((p/"preview/editorial-review.json").read_text())
            self.assertEqual(manifest["status"],"hold_no_stories")
            self.assertEqual(json.loads((p/"preview/x-drafts.json").read_text())["posts"],[])
if __name__=="__main__": unittest.main()
