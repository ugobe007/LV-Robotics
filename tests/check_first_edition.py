"""Exercise the actual styles and images with synthetic public cards; no remote data."""
import os
import threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
server=ThreadingHTTPServer(("127.0.0.1",0),SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
def color_contrast(fg,bg):
    def lum(s):
        nums=[int(v) for v in s[s.index("(")+1:s.index(")")].split(",")[:3]]
        rgb=[v/255 for v in nums]
        vals=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]
        return sum(v*w for v,w in zip(vals,[.2126,.7152,.0722]))
    a,b=sorted((lum(fg),lum(bg)))
    return (b+.05)/(a+.05)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("LV_CHROMIUM") or None,args=["--no-sandbox"])
    for width,height in [(1440,900),(390,844)]:
        page=browser.new_page(viewport={"width":width,"height":height},device_scale_factor=1)
        # No calls to production Supabase, ReadyForRobots or remote scripts.
        page.route("**/*",lambda route:route.continue_() if route.request.url.startswith(origin+"/") and route.request.resource_type!="script" else route.abort())
        for path in ["robots.html","sponsorship.html","community.html","about.html","news/"]:
            page.goto(origin+"/"+path,wait_until="domcontentloaded")
            if path=="robots.html":
                page.locator("#briefGrid").evaluate("(el)=>el.innerHTML='<article class=ri-brief-card><div class=ri-brief-top><span class=ri-brief-tag>Expansion</span><span class=ri-brief-impact>Score 80/100</span></div><h3>Fixture company</h3><p>Example demand signal, not a real event.</p></article>'")
                card="#briefGrid .ri-brief-card"
            elif path=="sponsorship.html":
                card=".benefit-card"
            elif path=="community.html":
                page.locator("#bulletinPosts").evaluate("(el)=>el.innerHTML='<div class=bulletin-post><img class=post-thumbnail src=/images/editorial/machining.jpg><div class=post-author-badge>Fixture member</div></div><div class=bulletin-post><img class=post-thumbnail src=/images/team/darius.webp><div class=post-author-badge>Fixture member</div></div>'")
                for photo in page.locator("#bulletinPosts .post-thumbnail").all():
                    assert photo.evaluate("e=>getComputedStyle(e).objectFit")=="contain"
                    assert photo.bounding_box()["height"]<=185
                card=None
            elif path=="about.html":
                assert page.locator(".lv-founder-grid img").count()==2
                card=None
            else:
                assert page.locator(".lv-issue-story").count()==9
                assert page.locator(".lv-issue-lead h3").is_visible()
                card=".lv-issue-story"
            if card:
                for tag in ["h3","p"]:
                    loc=page.locator(card).first.locator(tag).first
                    fg=loc.evaluate("e=>getComputedStyle(e).color")
                    bg=page.locator(card).first.evaluate("e=>getComputedStyle(e).backgroundColor")
                    assert color_contrast(fg,bg)>=4.5,(path,tag,fg,bg)
            if path in ("about.html","community.html","news/"):
                selector={"about.html":".lv-founder-grid img","community.html":".lv-photo-grid img","news/":".lv-issue-lead img"}[path]
                for img in page.locator(selector).all():
                    img.scroll_into_view_if_needed()
                    assert img.evaluate("e=>e.decode().then(()=>e.naturalWidth>0)"),path
            section={"about.html":".lv-founders","community.html":"#bulletinPosts","news/":".lv-first-issue","robots.html":"#brief","sponsorship.html":".why-sponsor-section"}[path]
            box=page.locator(section).bounding_box()
            assert box["x"]>=-1 and box["x"]+box["width"]<=width+1,(path,width,box)
            if os.getenv("LV_PREVIEW_DIR"):
                page.locator(section).screenshot(path=f"{os.environ['LV_PREVIEW_DIR']}/{path.replace('/','').replace('.html','')}-{width}.png")
            print(f"PASS {path} {width}px")
        page.close()
    browser.close()
server.shutdown()
