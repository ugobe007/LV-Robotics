"""Offline desktop/mobile visual regression for the supplied photos."""
import os
from datetime import datetime, timezone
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
            page.clock.install(time=datetime(2026,12,22,20,tzinfo=timezone.utc))
            page.goto(origin+"/")
            expect(page.locator("#hero-photo-count")).to_have_text("1 / 5")
            lead=page.locator(".lv-home-carousel img")
            assert lead.get_attribute("src")=="images/hero/robot-vegas.jpg"
            verify_photo(lead,width,"cover")
            copy_box=page.locator(".lv-home-copy").bounding_box()
            photo_box=lead.bounding_box()
            hero_box=page.locator(".lv-home-hero-grid").bounding_box()
            assert abs(hero_box["width"]-width)<=2,hero_box
            assert abs(photo_box["y"]-hero_box["y"])<=2,photo_box
            assert photo_box["width"]>=width*.7,photo_box
            assert photo_box["x"]+photo_box["width"]>=width-2,photo_box
            assert copy_box["y"]<photo_box["y"]+photo_box["height"],(copy_box,photo_box)
            assert page.locator(".lv-home-carousel").evaluate("el=>getComputedStyle(el,'::after').display")!="none"
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),width
            if out: page.locator(".lv-home-hero").screenshot(path=f"{out}/hero-lead-{width}.png")
            page.locator("#hero-photo-next").click()
            expect(page.locator("#hero-photo-count")).to_have_text("2 / 5")
            verify_photo(page.locator(".lv-home-carousel img"),width,"cover")
            if out: page.locator(".lv-home-carousel").screenshot(path=f"{out}/photo-carousel-{width}.png")
            page.locator("#hero-photo-next").click()
            expect(page.locator("#hero-photo-count")).to_have_text("3 / 5")
            verify_photo(page.locator(".lv-home-carousel img"),width,"cover")
            # A credit link inside an outer anchor used to split this grid into
            # four separate browser-repaired children and leave an empty row.
            editorial=page.locator(".lv-news-editorial")
            expect(editorial.locator(":scope > *")).to_have_count(2)
            feature=editorial.locator(":scope > article.lv-feature-story")
            expect(feature.locator("figure figcaption a")).to_have_attribute("href","photo-credits.html#owner-supplied")
            expect(feature.locator(".lv-feature-link")).to_have_attribute("href","research/robot-task-matching/")
            verify_photo(feature.locator("img"),width,"cover")
            headlines=editorial.locator("#home-news-list")
            expect(headlines.locator(".lv-headline-card").first).to_be_visible()
            fbox, hbox=feature.bounding_box(),headlines.bounding_box()
            if width>800:
                assert abs(fbox["y"]-hbox["y"])<=3,(fbox,hbox)
                assert fbox["x"]+fbox["width"]<=hbox["x"],(fbox,hbox)
                assert fbox["height"]<290,fbox
            else:
                assert 0<=hbox["y"]-fbox["y"]-fbox["height"]<=20,(fbox,hbox)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
            if out: page.locator(".lv-home-headlines").screenshot(path=f"{out}/panel-headlines-{width}.png")
            directory=page.locator(".lv-directory-feature")
            expect(directory.locator("#home-directory-count")).to_have_text(" · 211 models")
            assert directory.locator(".lv-directory-card").count()==3
            assert directory.bounding_box()["y"]<page.locator("#events").bounding_box()["y"]
            for img in directory.locator("img").all(): verify_photo(img,width,"contain")
            if out: directory.screenshot(path=f"{out}/directory-{width}.png")
            page.goto(origin+"/events.html")
            event_hero=page.locator(".lv-events-hero")
            event_photo=event_hero.locator(".lv-events-photo")
            event_img=event_photo.locator("img")
            assert event_img.get_attribute("src")=="images/photo-library/humanoid-exhibition.jpg"
            verify_photo(event_img,width,"cover")
            eb,pb=event_hero.bounding_box(),event_photo.bounding_box()
            assert abs(eb["width"]-width)<=2 and abs(eb["y"]-pb["y"])<=2,(eb,pb)
            assert abs(eb["height"]-pb["height"])<=2 and pb["x"]+pb["width"]>=width-2,(eb,pb)
            assert event_photo.evaluate("el=>getComputedStyle(el).borderWidth")=="0px"
            assert "linear-gradient" in event_photo.evaluate("el=>getComputedStyle(el,'::after').backgroundImage")
            expect(event_hero.get_by_role("link",name="Open Meetup calendar")).to_be_visible()
            assert event_hero.get_by_role("link",name="Browse past events").evaluate("el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}") 
            if out: event_hero.screenshot(path=f"{out}/panel-events-hero-{width}.png")
            expect(page.locator(".lv-save-date")).to_be_visible()
            expect(page.locator(".lv-save-date")).to_contain_text("Theme, venue and time to be announced.")
            expect(page.locator(".past-event-card")).to_have_count(3)
            for img in page.locator(".lv-past-visual img").all():
                img.scroll_into_view_if_needed()
                expect(img).to_be_visible()
                page.wait_for_function("el=>el.complete && el.naturalWidth>0",arg=img.element_handle())
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),width
            if out:
                page.locator("#events").screenshot(path=f"{out}/save-date-{width}.png")
                page.locator(".past-events-grid").screenshot(path=f"{out}/event-tiles-{width}.png")
            # The live renderer adds .event-image, whose legacy min-height was 220px.
            # Verify the actual computed and rendered height, rather than only the CSS declaration.
            target_height=142 if width>800 else 132
            for img in page.locator(".lv-past-visual img").all():
                box=img.bounding_box()
                styles=img.evaluate("el=>({height:getComputedStyle(el).height,minHeight:getComputedStyle(el).minHeight,maxHeight:getComputedStyle(el).maxHeight,fit:getComputedStyle(el).objectFit})")
                assert abs(box["height"]-target_height)<=1,(width,box,styles)
                assert styles["minHeight"]=="0px" and styles["fit"]=="contain",(width,styles)
            if width==1280:
                cards=page.locator(".past-event-card.has-event-photo").all()
                assert len(cards)==3
                heights=[card.bounding_box()["height"] for card in cards]
                assert max(heights)-min(heights)<=2,heights
            page.goto(origin+"/news/")
            for selector in (".lv-news-masthead",".lv-news-edition",".lv-newsroom-links"):
                for section in page.locator(selector).all():
                    padding=section.evaluate("el=>parseFloat(getComputedStyle(el).paddingTop)+parseFloat(getComputedStyle(el).paddingBottom)")
                    assert padding<=2,(width,selector,padding)
            assert page.locator(".lv-issue-actions a").first.get_attribute("href")=="briefs/2026-12-23.html"
            expect(page.locator(".lv-news-subscribe a")).to_be_visible()
            for img in page.locator("main img").all():
                img.scroll_into_view_if_needed()
                page.wait_for_function("el=>el.complete && el.naturalWidth>0",arg=img.element_handle(),timeout=10000)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),width
            if out:
                page.locator(".lv-news-masthead").screenshot(path=f"{out}/final-news-hero-{width}.png")
                page.locator(".lv-news-subscribe").screenshot(path=f"{out}/final-news-subscribe-{width}.png")
                page.locator(".lv-newsroom-links").screenshot(path=f"{out}/final-news-links-{width}.png")
            page.goto(origin+"/sponsorship.html")
            for card in page.locator(".sponsorship-hero .stat-card").all():
                assert card.evaluate("el=>parseFloat(getComputedStyle(el).paddingTop)")<=12
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),width
            if out: page.locator(".sponsorship-hero").screenshot(path=f"{out}/final-sponsor-hero-{width}.png")
            for name,route in (("community","community.html"),("join","membership.html"),("members","members.html"),("research","research/")):
                page.goto(origin+"/"+route)
                selector=".mc-account-hero img.mc-integrated-photo" if name=="members" else ".lv-collection-hero img"
                photo=page.locator(selector)
                expect(photo).to_have_count(1)
                verify_photo(photo,width,"cover" if name in ("community","members","join","research") else "contain")
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(route,width)
                if out: page.locator(".mc-account-hero" if name=="members" else ".lv-collection-hero").screenshot(path=f"{out}/photo-{name}-{width}.png")
                if name=="community":
                    assert page.locator(".lv-community-hero img").get_attribute("src")=="images/meetups/robot-demo-june-2024.webp"
                    hero_box=page.locator(".lv-community-hero").bounding_box()
                    photo_box=page.locator(".lv-community-hero img").bounding_box()
                    assert abs(hero_box["width"]-width)<=2,hero_box
                    assert abs(photo_box["y"]-hero_box["y"])<=2,photo_box
                    assert photo_box["width"]>=width*.6,photo_box
                    assert photo_box["x"]+photo_box["width"]>=width-2,photo_box
                    assert "linear-gradient" in page.locator(".lv-community-hero figure").evaluate("el=>getComputedStyle(el,'::after').backgroundImage")
                    portraits=page.locator(".lv-collection-portraits img")
                    assert portraits.count()==3
                    for img in portraits.all(): verify_photo(img,width)
                    gallery=page.locator(".lv-editorial-photos:not(.lv-collection-portraits) .lv-photo-grid")
                    # The gallery holds photographs taken at LV Robotics meetups only.
                    photos=gallery.locator("img")
                    assert photos.count()==7
                    for img in photos.all():
                        assert img.get_attribute("src").startswith("images/meetups/")
                        verify_photo(img,width,"cover")
                    boxes=[img.bounding_box() for img in photos.all()]
                    if width>900:
                        assert boxes[0]["width"]>boxes[1]["width"]*1.8,boxes
                        assert max(b["y"] for b in boxes[3:])-min(b["y"] for b in boxes[3:])<=2,boxes
                    else:
                        assert all(abs(b["width"]-boxes[0]["width"])<=2 for b in boxes),boxes
                    log=page.locator(".lv-meetup-years")
                    assert log.locator("li").count()==18
                    assert len(set(log.locator("li a").evaluate_all("a=>a.map(x=>x.href)")))==18
                    feed=page.locator("#bulletinPosts")
                    page.evaluate("""async () => {
                        const row=(id,user_id,media_url,text='Robot photo')=>({id,user_id,media_url,text,media_type:'image',created_at:'2026-12-21T00:00:00Z'});
                        const rows=[
                            row('d94dd9a7-dcfe-4bfc-8962-4f0a5f2b3ebb','a','images/community-1.jpg','From Scanners to Robots'),
                            row('first','a','images/editorial/cobot.png','Admin uploaded image'),
                            row('duplicate','b','https://lvrobotics.org/images/editorial/cobot.png?w=100'),
                            row('events-hero-reserved','a','images/photo-library/humanoid-exhibition.jpg'),
                            row('reserved','a','images/hero/community.jpg'),
                            row('carousel-reserved','a','images/community-collection/humanoid-demo.webp'),
                            row('event-reserved','a','images/photo-library/humanoid-fleet.webp'),
                            row('second','private-uuid','images/photo-library/icub-lab.jpg','A robotics interview'),
                            row('third','a','images/editorial/machining.jpg','Gallery: stage talk')
                        ];
                        sbClient={from:()=>({select:()=>({order:()=>({limit:async()=>({data:rows,error:null})})})}),auth:{getSession:async()=>({data:{session:null}})}};
                        await renderPostsFromSupabase();
                    }""")
                    expect(feed.locator(".bulletin-post")).to_have_count(3)
                    expect(page.locator(".gallery-title")).to_have_text("Latest Community Posts (3)")
                    assert feed.locator(".post-author-badge").all_text_contents()==["Photo archive","Community post","Photo archive"]
                    assert not feed.locator("[data-post-id=duplicate], [data-post-id=reserved], [data-post-id=events-hero-reserved]").count()
                    feed.locator("[data-post-id=second]").click()
                    expect(page.locator(".modal-author")).to_have_text("Community post")
                    page.locator(".modal-close").click()
                    # Only the newest three posts show until the visitor asks for the rest.
                    toggle=page.locator("#bulletinToggle")
                    expect(toggle).to_be_hidden()
                    page.evaluate("""() => {
                        const box=document.getElementById('bulletinPosts');
                        for(let i=0;i<5;i++){const post=box.lastElementChild.cloneNode(true);post.dataset.testCopy='1';box.appendChild(post);}
                        updatePostCounter();
                    }""")
                    expect(page.locator(".gallery-title")).to_have_text("Latest Community Posts (8)")
                    expect(feed.locator(".bulletin-post:visible")).to_have_count(3)
                    expect(toggle).to_have_text("Show all 8 posts")
                    toggle.click()
                    expect(feed.locator(".bulletin-post:visible")).to_have_count(8)
                    expect(toggle).to_have_text("Show fewer posts")
                    assert toggle.get_attribute("aria-expanded")=="true"
                    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),width
                    toggle.click()
                    expect(feed.locator(".bulletin-post:visible")).to_have_count(3)
                    assert feed.locator(".bulletin-post").count()==8
                    page.evaluate("""() => {document.querySelectorAll('[data-test-copy]').forEach(p=>p.remove());updatePostCounter();window.scrollTo(0,0);}""")
                    expect(toggle).to_be_hidden()
                    hero=page.locator(".lv-community-hero").bounding_box()
                    paths=page.locator(".lv-community-paths").bounding_box()
                    assert paths["y"]-hero["y"]-hero["height"]<=40,(hero,paths)
                    composer=page.locator(".post-form").bounding_box()
                    gallery_box=page.locator(".gallery-section").bounding_box()
                    assert abs(composer["width"]-gallery_box["width"])<=2,(composer,gallery_box)
                    if out:
                        page.locator(".lv-community-hero").screenshot(path=f"{out}/community-hero-{width}.png")
                        page.locator(".post-form").screenshot(path=f"{out}/composer-{width}.png")
                    columns=feed.evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ')")
                    expected=3 if width>850 else 2 if width>560 else 1
                    assert len(columns)==expected,(width,columns)
                    tiles=feed.locator(".bulletin-post img")
                    assert tiles.count()==3
                    for img in tiles.all():
                        verify_photo(img,width)
                        assert img.bounding_box()["height"]<=145.5
                    boxes=[img.bounding_box() for img in tiles.all()]
                    if width>850:
                        assert boxes[0]["x"]<boxes[1]["x"]<boxes[2]["x"],boxes
                        assert max(b["y"] for b in boxes)-min(b["y"] for b in boxes)<=1,boxes
                    elif width<=560:
                        assert boxes[0]["y"]<boxes[1]["y"]<boxes[2]["y"],boxes
                    if out: gallery.screenshot(path=f"{out}/community-tiles-{width}.png")
                    if out: page.locator(".bulletin-posts").screenshot(path=f"{out}/community-feed-{width}.png")
                    if out: page.locator(".lv-collection-portraits").screenshot(path=f"{out}/photo-portraits-{width}.png")
            print(f"PASS five refreshed placements and portrait collection at {width}px")
            page.close()
        browser.close()
finally:
    server.shutdown()
