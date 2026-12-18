"""Capture reproducible Review 3 screenshots from real browser interactions.

Run: python Review3/tests/capture_showcase.py
Each scene uses a fresh browser context so demo content does not affect local data.
"""

import functools
import http.server
import threading
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'Review3' / 'screenshots'


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def compose(page, title, body, kind='discussion', anonymous=False, poll=False):
    page.locator('#new-post').click()
    page.locator('#post-kind').select_option(kind)
    page.locator('#post-title').fill(title)
    page.locator('#post-body').fill(body)
    if anonymous:
        page.locator('#anonymous').check()
    if poll:
        page.locator('#add-poll').check()
        page.locator('#poll-question').fill('周末社团活动安排在哪一天？')
        page.locator('#poll-options').fill('周六下午\n周日下午\n下周再议')
    page.locator('#compose-form button[type="submit"]').click()


def reply(page, body, anonymous=False):
    page.locator('#reply-button').click()
    page.locator('#reply-body').fill(body)
    if anonymous:
        page.locator('#reply-anonymous').check()
    page.locator('#reply-form button[type="submit"]').click()


def capture(page, name):
    page.screenshot(path=str(OUT / name), full_page=True, animations='disabled')


def capture_focus(page, name, selector):
    page.locator(selector).screenshot(path=str(OUT / name), animations='disabled')


def main():
    OUT.mkdir(exist_ok=True)
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/' + quote('assets/UI原型/index.html')
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()

            def scene():
                context = browser.new_context(viewport={'width': 1440, 'height': 980}, device_scale_factor=1)
                page = context.new_page()
                page.goto(url)
                return context, page

            context, page = scene()
            feed_box = page.locator('.feed-column').bounding_box()
            page.screenshot(path=str(OUT / 'final-nine-boards-focus.png'),
                            clip={'x': feed_box['x'], 'y': feed_box['y'],
                                  'width': feed_box['width'], 'height': 720},
                            animations='disabled')
            page.locator('button[data-filter="十大讨论榜"]').click()
            capture(page, 'final-top-ten.png')
            capture_focus(page, 'final-top-ten-focus.png', '.feed-column')
            page.locator('#search').fill('图书馆 九点')
            page.wait_for_timeout(350)
            capture(page, 'final-search.png')
            context.close()

            context, page = scene()
            compose(page, '自习空间意见征集', '匿名讨论：希望图书馆增设晚间安静座位。', anonymous=True)
            reply(page, '我赞同，也希望有插座。', anonymous=True)
            page.locator('[data-quote-reply="0"]').click()
            page.locator('#reply-body').fill('引用一楼：可以一起向图书馆反馈。')
            page.locator('#reply-form button[type="submit"]').click()
            capture(page, 'final-anonymous-quote.png')
            capture_focus(page, 'final-anonymous-quote-focus.png', '.detail')
            context.close()

            context, page = scene()
            compose(page, '社团周末活动时间投票', '请根据实际课程安排投票，活动详情见社团公告。', poll=True)
            page.locator('[data-vote="o1"]').click()
            page.locator('[data-react="up"]').click()
            capture(page, 'final-poll-reaction.png')
            capture_focus(page, 'final-poll-reaction-focus.png', '.detail')
            context.close()

            context, page = scene()
            compose(page, '打印排版互助', '分享课程报告的页码与装订经验。')
            reply(page, '提交前检查目录与正文页码是否一致。')
            page.locator('#back').click()
            page.locator('#points-entry').click()
            page.locator('[data-support-goal="library-books"]').click()
            capture(page, 'final-points-goal.png')
            capture_focus(page, 'final-points-goal-focus.png', '.detail')
            context.close()

            context, page = scene()
            compose(page, '转让闲置台灯', '仅在校园公共区域当面检查，勿公开联系方式。', kind='item')
            capture(page, 'final-item.png')
            capture_focus(page, 'final-item-focus.png', '.detail')
            context.close()

            context, page = scene()
            compose(page, '课程报告排版教程', '第一步：核对章节标题。第二步：检查图表编号。第三步：导出并预览 PDF。', kind='tutorial')
            capture(page, 'final-tutorial.png')
            capture_focus(page, 'final-tutorial-focus.png', '.detail')
            context.close()

            context, page = scene()
            compose(page, '校园杯决赛观赛楼', '友善交流赛况，请勿发布未经核实的个人信息。', kind='sports')
            reply(page, '开场双方节奏很快。')
            capture(page, 'final-live.png')
            capture_focus(page, 'final-live-focus.png', '.detail')
            context.close()

            context, page = scene()
            page.locator('#moderator-entry').click()
            page.locator('[data-mod-view="accounts"]').click()
            page.locator('[data-account-reason="student-b"]').fill('连续发布重复广告')
            page.locator('[data-account-mute="student-b"]').click()
            capture_focus(page, 'final-account-controls-focus.png', '.moderator')
            context.close()

            context, page = scene()
            compose(page, '有人公开他人联系方式和住址', '帖子公开了同学的手机号、微信号和精确住址，并继续传播。请及时处理。')
            page.locator('#detail-report').click()
            page.locator('#report-reason').select_option('开盒、人肉或隐私泄露')
            page.locator('#report-form button[type="submit"]').click()
            page.locator('#moderator-entry').click()
            capture_focus(page, 'moderator-reports.png', '.moderator')
            context.close()

            context, page = scene()
            compose(page, '开放社团资料交流', '欢迎交流可公开分享的学习资料。')
            post_id = page.evaluate("JSON.parse(localStorage.getItem('campus-bbs-prototype-posts'))[0].id")
            page.locator('#account-switch').select_option('student-b')
            page.locator(f'[data-open="{post_id}"]').click()
            page.locator('#gift-amount').fill('3')
            page.locator('#gift-form button[type="submit"]').click()
            capture_focus(page, 'final-gift-focus.png', '.detail')
            context.close()

            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
