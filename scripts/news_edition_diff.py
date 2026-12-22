"""Identify new story identities without treating refreshed metadata as news."""
import json
import sys
from pathlib import Path

def identities(path):
    feed = json.loads(Path(path).read_text(encoding="utf-8"))
    records = feed["articles"]
    if not isinstance(records,list):
        raise ValueError("invalid article list")
    urls=set()
    for article in records:
        url=article["url"]
        if not isinstance(url,str) or not url.startswith("https://"):
            raise ValueError("invalid canonical story URL")
        urls.add(url)
    return urls

def main(args):
    if len(args)!=2:
        return 1
    try:
        new=identities(args[1])-identities(args[0])
    except (ValueError,KeyError,TypeError,OSError):
        print("Invalid edition metadata; manual review required.",file=sys.stderr)
        return 1
    print(f"New canonical story URLs: {len(new)}")
    return 0 if new else 2

if __name__=="__main__":
    sys.exit(main(sys.argv[1:]))
