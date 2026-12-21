#!/usr/bin/env python3
"""Static research publication smoke checks. Run from any directory."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
import unittest

ROOT = Path(__file__).resolve().parents[1]
SLUGS = ["automation-intent", "humanoid-readiness", "robot-task-matching"]
PAGES = ["research/index.html"] + [f"research/{slug}/index.html" for slug in SLUGS]

class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.h1 = 0
        self.links = []
        self.main = 0
        self.canonical = []
        self.feed(path.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "h1":
            self.h1 += 1
        if tag == "main" and a.get("id") == "main":
            self.main += 1
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical.append(a.get("href"))

class ResearchTest(unittest.TestCase):
    def test_articles_and_navigation(self):
        for path in PAGES:
            with self.subTest(page=path):
                file = ROOT / path
                page = Page(file)
                self.assertEqual(page.h1, 1)
                self.assertEqual(page.main, 1)
                self.assertIn("https://readyforrobots.com/", page.links)
                self.assertEqual(page.canonical, ["https://www.lvrobotics.org/" + path.removesuffix("index.html")])
                self.assertNotIn("github.com/ugobe007/Ready_For_Robots", file.read_text())
                for link in page.links:
                    parts = urlsplit(link)
                    if parts.scheme or parts.netloc or not parts.path:
                        continue
                    target = file.parent / unquote(parts.path)
                    if target.is_dir():
                        target = target / "index.html"
                    self.assertTrue(target.is_file(), (path, link))

        library = Page(ROOT / "research/index.html")
        for slug in SLUGS:
            self.assertIn(slug + "/", library.links)
            article = Page(ROOT / f"research/{slug}/index.html")
            self.assertIn("../", article.links)

    def test_discoverability_and_delivery(self):
        for path in ["index.html", "robots.html", "vision.html", "about.html",
                     "contact.html", "community.html", "sponsorship.html", "membership.html"]:
            self.assertIn("research/", Page(ROOT / path).links, path)
        self.assertIn("COPY research/ /usr/share/nginx/html/research/", (ROOT / "Dockerfile").read_text())
        nginx = (ROOT / "nginx.conf").read_text()
        self.assertIn("location = /research", nginx)
        self.assertIn("return 301 /research/", nginx)
        self.assertIn("location ^~ /research/", nginx)
        self.assertIn("try_files $uri $uri/ =404;", nginx)
        self.assertTrue((ROOT / "css/research.css").is_file())

if __name__ == "__main__":
    unittest.main()
