"""Record a short, cursor-annotated GIF demo of the Review 3 prototype.

Run: python Review3/tests/capture_demo_gif.py
Output: Review3/screenshots/campus-bbs-demo.gif

Each frame is a viewport screenshot with a red arrow drawn at the pointer
position so viewers can see exactly what is hovered or clicked. The cursor is
drawn after downscaling in pure red so it survives GIF palette quantization.
The demo runs in a throwaway browser context and clears local storage first, so
it never touches the developer's own prototype data.
"""

import functools
import http.server
import io
import threading
from pathlib import Path
from urllib.parse import quote

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'Review3' / 'screenshots'
GIF = OUT / 'campus-bbs-demo.gif'
FRAME_MS = 1150  # hold time per frame
MAX_W = 980  # downscale width to keep the file small
CURSOR_SCALE = 1.8


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


# Classic mouse-pointer arrow, tip at the origin, in a ~15x21 grid.
CURSOR_PTS = [
    (0, 0), (0, 19), (4.4, 15.2), (7.4, 20.6), (8.3, 19.7),
    (5.8, 14.4), (14.8, 13.6),
]


def draw_cursor(img, x, y, scale=CURSOR_SCALE):
    pts = [(int(x + px * scale), int(y + py * scale)) for px, py in CURSOR_PTS]
    draw = ImageDraw.Draw(img)
    draw.polygon(pts, fill=(255, 0, 0), outline=(255, 255, 255), width=3)
    return img


class DemoRecorder:
    def __init__(self, page):
        self.page = page
        self.frames = []  # list of (PIL.Image, cursor_x, cursor_y)

    def frame(self, x, y):
        raw = self.page.screenshot(type='png', animations='disabled')
        img = Image.open(io.BytesIO(raw)).convert('RGB')
        self.frames.append((img, x, y))

    def center(self, selector):
        loc = self.page.locator(selector).first
        loc.scroll_into_view_if_needed()
        box = loc.bounding_box()
        return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2

    def hover(self, selector):
        x, y = self.center(selector)
        self.page.mouse.move(x, y)
        self.frame(x, y)

    def click(self, selector, text=None):
        x, y = self.center(selector)
        self.page.mouse.move(x, y)
        if text is not None:
            self.page.mouse.click(x, y)
            self.page.keyboard.type(text, delay=30)
        else:
            self.page.mouse.click(x, y)
        self.frame(x, y)
        self.page.wait_for_timeout(350)


def main():
    OUT.mkdir(exist_ok=True)
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/' + quote('assets/UI原型/index.html')

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 1280, 'height': 820})
        page.goto(url)
        page.evaluate('localStorage.clear()')
        page.reload()
        rec = DemoRecorder(page)

        # 1. Browse the feed.
        rec.hover('article.post .post-main')

        # 2. Search by keyword.
        rec.click('#search', text='图书')

        # 3. Open the top-ten ranking.
        rec.click('button[data-filter="十大讨论榜"]')

        # 4. Open the first ranked post.
        rec.click('article.post .post-main')

        # 5. Like / dislike the post.
        rec.click('[data-react]')

        # 6. Quote-reply.
        rec.click('#reply-button')

        # 7. Mobile: switch to the manager demo account.
        page.set_viewport_size({'width': 390, 'height': 820})
        rec.click('#moderator-entry')

        # 8. Mobile: open content management.
        rec.click('[data-mod-view="content"]')

        browser.close()

    if not rec.frames:
        raise SystemExit('No frames captured')

    # Downscale, scale cursor coordinates, then draw the cursor in pure red.
    ratio = min(1.0, MAX_W / rec.frames[0][0].width)
    scaled = []
    for img, x, y in rec.frames:
        if ratio < 1.0:
            img = img.resize((int(img.width * ratio), int(img.height * ratio)), Image.LANCZOS)
            x, y = x * ratio, y * ratio
        scaled.append(draw_cursor(img, x, y))

    durations = [FRAME_MS] * len(scaled)
    scaled[0].save(
        GIF, save_all=True, append_images=scaled[1:],
        duration=durations, loop=0, optimize=True, disposal=2,
    )
    print(f'GIF written: {GIF} ({GIF.stat().st_size / 1024:.1f} KiB, {len(scaled)} frames)')


if __name__ == '__main__':
    main()
