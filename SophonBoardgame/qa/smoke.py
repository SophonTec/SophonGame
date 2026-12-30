"""Local browser regression checks. Use --live to check only public GETs."""

import argparse
import os
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--live", action="store_true")
args = parser.parse_args()
base = (
    "https://boardgame.sophontex.com/"
    if args.live
    else "http://127.0.0.1:%d/" % int(os.environ.get("PORT", "18662"))
)
games = ['xiangqi', 'go', 'chess', 'mahjong', 'army-chess', 'gomoku', 'reversi', 'chinese-checkers', 'ludo', 'jungle', 'checkers', 'connect4', 'doudizhu', 'guandan', 'sudoku', 'four-army', 'banqi', 'klotski', 'backgammon', 'shogi', 'janggi', 'mancala', 'morris', 'hex', 'tractor', 'bridge', 'hearts', 'solitaire', 'spider', 'freecell', 'minesweeper', 'tangram', 'sokoban', 'hanoi', 'tictactoe']


def target(game, lang):
    return "https://" + game + ".sophontex.com/?lang=" + lang


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
    page = browser.new_page(reduced_motion="reduce")
    page.set_default_timeout(10000)
    page.set_default_navigation_timeout(25000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def safe_route(route):
        if route.request.method not in ("GET", "HEAD"):
            return route.abort()
        if not args.live and route.request.url.startswith("https:"):
            return route.fulfill(
                status=200, content_type="text/html", body="<b>Local game stub</b>"
            )
        return route.continue_()

    page.route("**/*", safe_route)

    def visit(path=""):
        response = page.goto(base + path)
        assert response.status == 200
        page.wait_for_load_state("networkidle")
        expect(page.locator("#random")).to_be_visible()

    def check(lang):
        expect(page.locator("html")).to_have_attribute(
            "lang", "en" if lang == "en" else "zh-CN"
        )
        expect(page.locator("[data-lang=" + lang + "]")).to_have_attribute(
            "aria-pressed", "true"
        )
        assert page.locator(".card").evaluate_all("(a)=>a.map(x=>x.href)") == [
            target(g, lang) for g in games
        ]
        assert page.locator(".card img").evaluate_all(
            "(imgs)=>imgs.every(i=>i.complete && i.naturalWidth>=1000)"
        )
        print(lang, page.title(), flush=True)

    visit()
    check("zh")
    for lang in ["en", "zh"]:
        page.locator("[data-lang=" + lang + "]").click()
        check(lang)
        for w, h in [
            (320, 650),
            (375, 667),
            (390, 844),
            (414, 840),
            (700, 760),
            (701, 1024),
            (768, 1024),
            (941, 900),
            (1024, 740),
            (1280, 720),
            (1440, 900),
            (1920, 1080),
        ]:
            page.set_viewport_size({"width": w, "height": h})
            assert page.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
     [...document.querySelectorAll('.card,h1,button')].every(el=>el.scrollWidth<=el.clientWidth+1) &&
     document.querySelector('h1').offsetHeight<60"""), (w, h, lang)
            if w >= 1280:
                assert page.locator(".games").evaluate(
                    "(g)=>g.getBoundingClientRect().top<innerHeight/2"
                )
        if not args.live:
            visit()
            check(lang)
    if not args.live:
        visit("?lang=en")
        check("en")
        page.locator('[data-view="fav"]').click()
        expect(page.locator("#empty")).to_be_visible()
        page.locator('[data-view="all"]').click()
        page.locator(".star").last.click()
        page.reload()
        page.locator('[data-view="fav"]').click()
        expect(page.locator(".card:visible")).to_have_count(1)
        expect(page.locator(".card:visible")).to_have_attribute("href",target(games[-1],"en"))
        page.locator(".star:visible").click()
        expect(page.locator("#random")).to_be_disabled()
        page.locator('[data-view="all"]').click()
        page.evaluate("""window.chosen=[]; document.addEventListener('click', e=>{
      const a=e.target.closest('a');
      if(a){e.preventDefault();window.chosen.push(a.href)}
  })""")
        for i in range(len(games)):
            page.evaluate("(i)=>Math.random=()=>(i+.5)/document.links.length", i)
            page.locator("#random").click()
        assert page.evaluate("window.chosen") == [target(g, "en") for g in games]
        page.locator('[data-view="recent"]').click()
        expect(page.locator(".card:visible")).to_have_count(12)
        page.locator('[data-view="all"]').click()
        print("Random choice covers all games")
        nojs = browser.new_page(java_script_enabled=False)
        nojs.goto(base)
        expect(nojs.locator("a.card")).to_have_count(len(games))
        nojs.close()
    for lang in ["zh", "en"]:
        visit("?lang=" + lang)
        for i, g in enumerate(games):
            with page.expect_navigation(wait_until="domcontentloaded") as navigation:
                page.locator("a.card").nth(i).click()
            assert navigation.value.status == 200
            assert page.url == target(g, lang), (page.url, g)
            if args.live:
                expect(page.locator("html")).to_have_attribute(
                    "lang", "en" if lang == "en" else "zh-CN"
                )
                expect(page.locator("body button").first).to_be_visible()
            print(lang, g, "OK", page.title(), flush=True)
            page.go_back(wait_until="domcontentloaded")
            expect(page.locator("[data-lang=" + lang + "]")).to_have_attribute(
                "aria-pressed", "true"
            )
    assert not errors, errors
    browser.close()
