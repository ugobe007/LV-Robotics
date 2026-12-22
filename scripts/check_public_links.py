"""Audit public static links against source files and the constructed Nginx image.

Do not fetch external sites or submit forms: their availability is a separate,
read-only release review. Compare response bytes to reject SPA soft-404s.
"""
import argparse
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://www.lvrobotics.org/"
HOSTS = {"lvrobotics.org", "www.lvrobotics.org", "lv-robotics.fly.dev"}
ALIASES = {"events": "events.html", "members": "members.html",
           "research": "research/index.html", "news": "news/index.html"}


class Document(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.ids, self.links = set(), []
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.add(attrs["id"])
        if tag == "a":
            if attrs.get("name"):
                self.ids.add(attrs["name"])
            if "href" in attrs:
                self.links.append(attrs["href"] or "")


def target(path):
    path = unquote(path).lstrip("/")
    path = ALIASES.get(path, path)
    if not path or path.endswith("/"):
        path += "index.html"
    return path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--origin", default=None,
                        help="Local nginx origin; compare served bytes to exact source")
    args = parser.parse_args()
    pages = sorted([*ROOT.glob("*.html"), *ROOT.glob("research/**/index.html"),
                    *ROOT.glob("news/index.html")])
    pages = [p for p in pages if p.name != "admin.html"]
    docs = {p.relative_to(ROOT).as_posix(): Document(p.read_text(encoding="utf-8"))
            for p in pages}
    external, requests, errors = set(), defaultdict(set), []
    instance_count = 0
    for source, doc in docs.items():
        for href in doc.links:
            instance_count += 1
            if not href.strip():
                errors.append(f"{source}: empty href")
                continue
            url = urlsplit(urljoin(SITE + source, href))
            if url.scheme not in {"http", "https"}:
                if url.scheme not in {"mailto", "tel"}:
                    errors.append(f"{source}: unsupported scheme {href}")
                continue
            if url.netloc not in HOSTS:
                external.add(url.geturl())
                continue
            file = target(url.path)
            path = ROOT / file
            if not path.is_file() or not path.resolve().is_relative_to(ROOT):
                errors.append(f"{source}: missing path {href}")
                continue
            if url.fragment and path.suffix == ".html":
                destination = docs.get(file) or Document(path.read_text(encoding="utf-8"))
                if unquote(url.fragment) not in destination.ids:
                    errors.append(f"{source}: missing anchor {href}")
            requests[(url.path or "/", url.query, file)].add(source)
    if args.origin:
        for (path, query, file), sources in sorted(requests.items()):
            address = args.origin.rstrip("/") + path + ("?" + query if query else "")
            try:
                with urlopen(address, timeout=8) as response:
                    if response.status != 200 or response.read() != (ROOT / file).read_bytes():
                        errors.append(f"{path}: served content differs from {file}")
            except Exception as exc:
                errors.append(f"{path}: {exc}")
    print(f"{len(docs)} pages, {instance_count} link instances, "
          f"{len(requests)} distinct internal request paths, "
          f"{len(external)} distinct external destinations (not fetched)")
    for error in errors:
        print("FAIL:", error)
    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
