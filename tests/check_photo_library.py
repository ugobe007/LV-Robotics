"""Photo uniqueness and source integrity across the public editorial placements."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
from collections import defaultdict
import hashlib, json,re
ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/'photo-assets.json').read_text())
assert len(manifest)>=19
assert len({a['sha256'] for a in manifest})==len(manifest)
assert len({a['source'] for a in manifest})==len(manifest)
credits=(ROOT/'photo-credits.html').read_text()
for a in manifest:
    assert hashlib.sha256((ROOT/a['path']).read_bytes()).hexdigest()==a['sha256'],a['path']
    assert a['source'] in credits and a['license_url'] in credits and a['author'] in credits,a['path']
    assert a['width']>=330 and a['height']>=150,a['path']
class Images(HTMLParser):
    def __init__(self):super().__init__();self.paths=[]
    def handle_starttag(self,tag,attrs):
        x=dict(attrs)
        if tag=='img' and 'src' in x:
            src=urlsplit(x['src']).path
            if 'images/' in src:self.paths.append('images/'+src.split('images/',1)[1])
pages=['index.html','community.html','events.html','news/index.html','research/index.html']
seen=defaultdict(list)
for page in pages:
    p=Images();p.feed((ROOT/page).read_text())
    for path in p.paths:
        if any(t in path for t in ['logo','mark','icon']):continue
        if path.startswith('images/little_robot_'):continue
        seen[path].append(page)
        assert (ROOT/path).is_file(),path
assert not {p:v for p,v in seen.items() if len(v)>1},seen
# Other public pages' images must not reuse the new library assets.
for page in ROOT.glob('*.html'):
    if page.name in pages or page.name=='photo-credits.html':continue
    p=Images();p.feed(page.read_text())
    assert not set(p.paths)&{a['path'] for a in manifest},page
calendar=(ROOT/'js/event-calendar.js').read_text()
mapping=calendar.split('const illustrativeByTitle={',1)[1].split('};',1)[0]
mapped=re.findall(r"'([^']+)':'(images/[^']+)'",mapping)
assert len({p for _,p in mapped})==len(mapped)
for _,p in mapped:
    assert (ROOT/p).is_file(),p
    assert all(x=='events.html' for x in seen.get(p,[])),p
placements=set(seen)|{p for _,p in mapped}
assert all(a['path'] in placements for a in manifest), 'Unused new photo'
carousel=(ROOT/'js/home-live.js').read_text().split('const photos = [',1)[1].split('];',1)[0]
for p in re.findall(r"src:'([^']+)'",carousel):
    assert all(x=='index.html' for x in seen.get(p,[])),p
    if p!='images/hero/robot-vegas.jpg':assert p not in seen,p
print(f'PASS: {len(manifest)} new unique licensed files; {len(placements)} distinct editorial image paths, event mappings, source credits and protected carousel')
