"""Offline desktop/mobile visual regression for the supplied photos."""
import os
import threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
server=ThreadingHTTPServer(("127.0.0.1",0),SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
out=os.environ.get("LV_PREVIEW_DIR")
if out: Path(out).mkdir(parents=True,exist_ok=True)

def verify_photo(img,width,fit="contain"):
    img.scroll_into_view_if_needed()
    # Scrolling starts native lazy loading, but it does not guarantee that
    # the browser has selected and loaded the image's current source yet.
    # Wait for the real image (not a fixed sleep or a suppressed error).
    source=img.get_attribute("src")
    handle=img.element_handle()
    assert handle is not None,source
    img.page.wait_for_function(
        "el=>el.complete && el.naturalWidth>0 && el.naturalHeight>0",
        arg=handle,timeout=10000,
    )
    assert img.evaluate("el=>el.decode().then(()=>el.naturalWidth>0)"),source
    assert img.evaluate("el=>getComputedStyle(el).objectFit")==fit
    box=img.bounding_box()
    assert box["x"]>=-1 and box["x"]+box["width"]<=width+1,box
    assert img.get_attribute("alt")

try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("LV_CHROMIUM") or None,args=["--no-sandbox"])
        for width,height in ((1280,900),(390,844),(320,800)):
            page=browser.new_page(viewport={"width":width,"height":height},reduced_motion="reduce")
            page.route("**/*",lambda route:route.continue_() if route.request.url.startswith(origin+"/") and not route.request.url.startswith(origin+"/rfr-api/") else route.abort())
            page.goto(origin+"/")
            expect(page.locator("#hero-photo-count")).to_have_text("1 / 5")
            lead=page.locator(".lv-home-carousel img")
            assert lead.get_attribute("src")=="images/editorial/valkyrie.jpg"
            verify_photo(lead,width)
            copy_box=page.locator(".lv-home-copy").bounding_box()
            photo_box=lead.bounding_box()
            if width>=801:
                assert copy_box["x"]+copy_box["width"]<=photo_box["x"]+1
            else:
                assert copy_box["y"]+copy_box["height"]<=photo_box["y"]+1
            if out: page.locator(".lv-home-hero").screenshot(path=f"{out}/hero-lead-{width}.png")
            page.locator("#hero-photo-next").click()
            expect(page.locator("#hero-photo-count")).to_have_text("2 / 5")
            verify_photo(page.locator(".lv-home-carousel img"),width)
            if out: page.locator(".lv-home-carousel").screenshot(path=f"{out}/photo-carousel-{width}.png")
            page.locator("#hero-photo-next").click()
            expect(page.locator("#hero-photo-count")).to_have_text("3 / 5")
            verify_photo(page.locator(".lv-home-carousel img"),width,"cover")
            for name,route in (("community","community.html"),("join","membership.html"),("members","members.html"),("research","research/")):
                page.goto(origin+"/"+route)
                verify_photo(page.locator(".lv-collection-hero img"),width)
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(route,width)
                if out: page.locator(".lv-collection-hero").screenshot(path=f"{out}/photo-{name}-{width}.png")
                if name=="community":
                    portraits=page.locator(".lv-collection-portraits img")
                    assert portraits.count()==2
                    for img in portraits.all(): verify_photo(img,width)
                    if out: page.locator(".lv-collection-portraits").screenshot(path=f"{out}/photo-portraits-{width}.png")
            print(f"PASS five refreshed placements and portrait collection at {width}px")
            page.close()
        browser.close()
finally:
    server.shutdown()
