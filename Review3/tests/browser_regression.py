"""Run with python Review3/tests/browser_regression.py -v.

Uses Playwright with a loopback server and a fresh browser context per test.
REVIEW3_BROWSER selects chromium (default), edge, or firefox.
"""

import functools
import http.server
import os
import re
import threading
import unittest
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import expect, sync_playwright


POSTS = 'campus-bbs-prototype-posts'
REPORTS = 'campus-bbs-prototype-reports'
FAVORITES = 'campus-bbs-prototype-favorites'
AUDIT = 'campus-bbs-prototype-audit'
ANONYMOUS = re.compile(r'^匿名 #\d{5}$')


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class PrototypeRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parents[2]
        handler = functools.partial(QuietHandler, directory=str(root))
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
        cls.addClassCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.shutdown)
        cls.url = f'http://127.0.0.1:{server.server_port}/' + quote('assets/UI原型/index.html')
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        browser_name = os.environ.get('REVIEW3_BROWSER', 'chromium')
        if browser_name == 'edge':
            cls.browser = playwright.chromium.launch(channel='msedge')
        elif browser_name in ('chromium', 'firefox'):
            cls.browser = getattr(playwright, browser_name).launch()
        else:
            raise ValueError('REVIEW3_BROWSER must be chromium, edge, or firefox')
        cls.addClassCleanup(cls.browser.close)
        print(f'Browser: {browser_name} {cls.browser.version}', flush=True)

    def setUp(self):
        context = self.browser.new_context(viewport={'width': 1280, 'height': 800})
        self.addCleanup(context.close)
        self.page = context.new_page()
        self.page.set_default_timeout(4500)
        self.page_errors = []
        self.page.on('pageerror', lambda error: self.page_errors.append(str(error)))
        self.page.goto(self.url)
        expect(self.page.locator('[data-post]')).to_have_count(18)

    def tearDown(self):
        self.assertEqual(self.page_errors, [], 'Unhandled browser errors')

    def ui(self, selector):
        return self.page.locator(selector)

    def read(self, key):
        return self.page.evaluate('key => JSON.parse(localStorage.getItem(key))', key)

    def write(self, key, value):
        self.page.evaluate('([key,value]) => localStorage.setItem(key, JSON.stringify(value))', [key, value])

    def fail_write(self, key):
        # Fail exactly once so the next attempt can verify recovery or retry.
        self.page.evaluate("""key => {
            const write = Storage.prototype.setItem;
            Storage.prototype.setItem = function(name, value) {
                if (name === key) {
                    Storage.prototype.setItem = write;
                    throw new DOMException('Test fixture: storage full', 'QuotaExceededError');
                }
                return write.call(this, name, value);
            };
        }""", key)

    def compose(self, title, body, board=None, anonymous=False):
        self.ui('#new-post').click()
        self.ui('#post-title').fill(title)
        self.ui('#post-body').fill(body)
        if board:
            self.ui('#board').select_option(board)
        if anonymous:
            self.ui('#anonymous').check()

    def open_details(self, post_id='p1'):
        self.ui(f'[data-open="{post_id}"]').click()
        expect(self.ui('.detail')).to_be_visible()

    def reply(self, text, anonymous=False):
        self.ui('#reply-button').click()
        self.ui('#reply-body').fill(text)
        if anonymous:
            self.ui('#reply-anonymous').check()
        self.ui('#reply-form button[type="submit"]').click()

    def submit_report(self, post_id='p1', reason='开盒、人肉或隐私泄露'):
        self.ui(f'[data-report="{post_id}"]').click()
        self.ui('#report-reason').select_option(reason)
        self.ui('#report-form button[type="submit"]').click()

    def test_01_anonymous_publish_search_reply_and_reload(self):
        self.compose('回归案例：社团场地', '小组需要一间周末排练室。', '社团活动', True)
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('.detail h1')).to_have_text('回归案例：社团场地')
        label = self.ui('.detail .meta').first.inner_text()
        self.assertRegex(label, ANONYMOUS)
        self.reply('周日上午可以联系场地管理员。', True)
        expect(self.ui('.reply p')).to_have_text('周日上午可以联系场地管理员。')
        expect(self.ui('.reply q')).to_have_text('小组需要一间周末排练室。')
        reply_label = self.ui('.reply strong').inner_text()
        self.assertRegex(reply_label, ANONYMOUS)
        self.assertEqual(reply_label, label)
        post = self.read(POSTS)[0]
        self.page.reload()
        self.ui('button[data-filter="社团活动"]').click()
        self.ui('#search').fill('周末排练室')
        expect(self.ui('[data-post]')).to_have_count(1)
        self.open_details(post['id'])
        expect(self.ui('.detail .meta').first).to_have_text(label)
        expect(self.ui('.reply strong')).to_have_text(reply_label)

    def test_02_invalid_compose_preserves_fields(self):
        original = self.read(POSTS)
        self.compose('    ', '保留这段正文')
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('#compose-notice')).to_contain_text('请填写标题和正文')
        expect(self.ui('#post-body')).to_have_value('保留这段正文')
        self.assertEqual(self.read(POSTS), original)
        self.ui('#cancel').click()
        expect(self.ui('#new-post')).to_be_focused()

    def test_03_compose_failure_keeps_draft_for_retry(self):
        original = self.read(POSTS)
        self.compose('发布失败回归', '这份正文应保留。', anonymous=True)
        self.fail_write(POSTS)
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('#compose-notice')).to_contain_text('没有保存')
        expect(self.ui('#post-title')).to_have_value('发布失败回归')
        expect(self.ui('#anonymous')).to_be_checked()
        self.assertEqual(self.read(POSTS), original)
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('.detail h1')).to_have_text('发布失败回归')
        self.assertEqual(len(self.read(POSTS)), len(original) + 1)

    def test_04_reply_failure_keeps_draft_for_retry(self):
        original = self.read(POSTS)
        self.open_details()
        self.fail_write(POSTS)
        self.reply('写入失败时保留回复', True)
        expect(self.ui('#reply-notice')).to_contain_text('没有保存')
        expect(self.ui('#reply-body')).to_have_value('写入失败时保留回复')
        expect(self.ui('#reply-anonymous')).to_be_checked()
        self.assertEqual(self.read(POSTS), original)
        self.ui('#reply-form button[type="submit"]').click()
        expect(self.ui('.reply').last).to_contain_text('写入失败时保留回复')
        self.assertEqual(len(self.read(POSTS)[0]['replies']), len(original[0]['replies']) + 1)

    def test_05_whitespace_reply_gets_feedback(self):
        original = self.read(POSTS)
        self.open_details()
        self.reply('    ')
        expect(self.ui('#reply-notice')).to_be_visible(timeout=1500)
        self.assertEqual(self.read(POSTS), original)

    def test_06_post_limit_rejects_sixth_without_discarding_draft(self):
        posts = self.read(POSTS)
        now = self.page.evaluate('Date.now()')
        posts.extend({**posts[0], 'id': f'fixture{index}', 'createdAt': now} for index in range(5))
        self.write(POSTS, posts)
        self.page.reload()
        self.compose('超出发帖频率', '这条只用于测试')
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('#compose-notice')).to_contain_text('操作较频繁')
        expect(self.ui('#post-title')).to_have_value('超出发帖频率')
        self.assertEqual(self.read(POSTS), posts)

    def test_07_large_thread_stays_open_but_account_flood_is_limited(self):
        posts = self.read(POSTS)
        now = self.page.evaluate('Date.now()')
        posts[0]['replies'] = [{'author': '测试', 'body': str(i)} for i in range(100)]
        self.write(POSTS, posts)
        self.page.reload()
        self.open_details()
        expect(self.ui('#reply-button')).to_be_enabled()
        self.reply('第一百零一条仍能保存')
        self.assertEqual(len(self.read(POSTS)[0]['replies']), 101)
        posts = self.read(POSTS)
        posts[1]['replies'] = [{'author': '同学 A', 'accountId': 'student-a',
                                'body': f'跨楼回复{i}', 'createdAt': now} for i in range(12)]
        self.write(POSTS, posts)
        self.page.reload()
        self.open_details()
        self.reply('跨楼高频应暂缓')
        expect(self.ui('#reply-notice')).to_contain_text('操作较频繁')
        self.assertEqual(len(self.read(POSTS)[0]['replies']), 101)

    def test_08_search_category_empty_clear_and_focus(self):
        self.ui('#search').fill('图书馆')
        expect(self.ui('[data-post]')).to_have_count(1)
        expect(self.ui('#search')).to_be_focused()
        self.ui('button[data-filter="失物招领"]').click()
        expect(self.ui('.feed-panel .empty')).to_contain_text('没有找到')
        self.ui('#clear-search').click()
        expect(self.ui('#search')).to_have_value('')
        expect(self.ui('#search')).to_be_focused()
        expect(self.ui('[data-post]')).to_have_count(2)

    def test_09_favorite_persistence_filter_and_failed_removal(self):
        self.ui('[data-favorite="p1"]').click()
        self.page.reload()
        self.ui('button[data-filter="我的收藏"]').click()
        expect(self.ui('[data-post]')).to_have_count(1)
        self.fail_write(FAVORITES)
        self.ui('[data-favorite="p1"]').click()
        expect(self.ui('#toast')).to_contain_text('收藏状态未更改')
        expect(self.ui('[data-favorite="p1"]')).to_have_attribute('aria-pressed', 'true')
        self.assertEqual(self.read(FAVORITES), ['p1'])
        self.ui('[data-favorite="p1"]').click()
        expect(self.ui('.feed-panel .empty')).to_contain_text('收藏')
        expect(self.ui('[data-post]')).to_have_count(0)
        self.assertFalse(self.read(FAVORITES))

    def test_10_report_duplicate_and_dismiss_history(self):
        self.submit_report(reason='人身攻击或骚扰')
        self.ui('[data-report="p1"]').click()
        expect(self.ui('#report-form button[type="submit"]')).to_be_disabled()
        expect(self.ui('#report-notice')).to_contain_text('已有待处理')
        self.ui('#cancel').click()
        self.ui('#moderator-entry').click()
        expect(self.ui('.mod-item')).to_contain_text('人身攻击或骚扰')
        self.ui('[data-report-dismiss]').click()
        expect(self.ui('.mod-item')).to_contain_text('已驳回')
        self.assertEqual([record['status'] for record in self.read(REPORTS)], ['dismissed'])
        self.page.reload()
        self.ui('#moderator-entry').click()
        expect(self.ui('.mod-item')).to_contain_text('已驳回')

    def test_10b_reply_report_enters_moderation_queue(self):
        self.open_details('p1')
        expect(self.ui('[data-report-reply]')).to_have_count(1)
        self.ui('[data-report-reply]').click()
        self.ui('#report-reason').select_option('开盒、人肉或隐私泄露')
        self.ui('#report-form button[type="submit"]').click()
        self.ui('#moderator-entry').click()
        expect(self.ui('.mod-item')).to_contain_text('开盒、人肉或隐私泄露')
        self.ui('[data-report-hide-reply]').click()
        expect(self.ui('.mod-item')).to_contain_text('已隐藏')

    def test_11_report_write_failure_leaves_no_pending_record(self):
        self.ui('[data-report="p1"]').click()
        self.fail_write(REPORTS)
        self.ui('#report-form button[type="submit"]').click()
        expect(self.ui('#report-notice')).to_contain_text('没有保存')
        self.assertFalse(self.read(REPORTS))
        self.ui('#report-form button[type="submit"]').click()
        self.assertEqual([record['status'] for record in self.read(REPORTS)], ['pending'])

    def test_12_report_hide_rolls_back_both_keys_on_second_write_failure(self):
        self.submit_report()
        original = [self.read(POSTS), self.read(REPORTS)]
        self.ui('#moderator-entry').click()
        self.fail_write(REPORTS)
        self.ui('[data-report-hide="p1"]').click()
        expect(self.ui('#toast')).to_contain_text('管理操作未保存')
        expect(self.ui('[data-report-hide="p1"]')).to_be_visible()
        self.assertEqual([self.read(POSTS), self.read(REPORTS)], original)
        self.ui('#mod-back').click()
        expect(self.ui('[data-post="p1"]')).to_be_visible()

    def test_13_report_hide_content_restore_with_consistent_history(self):
        self.submit_report()
        self.ui('#moderator-entry').click()
        self.ui('[data-report-hide="p1"]').click()
        self.assertEqual(self.read(REPORTS)[0]['status'], 'actioned')
        self.ui('#mod-back').click()
        expect(self.ui('[data-post="p1"]')).to_have_count(0)
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="content"]').click()
        self.ui('[data-content-toggle="p1"]').click()
        self.assertFalse(self.read(POSTS)[0]['hidden'])
        self.assertEqual(self.read(REPORTS)[0]['status'], 'restored')
        self.ui('[data-mod-view="reports"]').click()
        expect(self.ui('.mod-item')).to_contain_text('已恢复')
        self.ui('#mod-back').click()
        expect(self.ui('[data-post="p1"]')).to_be_visible()

    def test_14_damaged_storage_recovers_without_empty_list_regression(self):
        self.write(POSTS, [None])
        self.page.reload()
        expect(self.ui('[data-post]')).to_have_count(18)
        self.write(POSTS, [])
        self.page.reload()
        expect(self.ui('[data-post]')).to_have_count(0)
        expect(self.ui('.feed-panel .empty')).to_be_visible()

    def test_15_narrow_view_keeps_primary_controls_reachable(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        self.ui('#new-post').click()
        expect(self.ui('#post-title')).to_be_focused()
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        self.ui('#cancel').click()
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="content"]').click()
        expect(self.ui('[data-content-toggle="p1"]')).to_be_visible()
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= innerWidth'))

    def test_16_keyboard_post_navigation_returns_focus(self):
        trigger = self.ui('[data-post="p1"] .post-main')
        trigger.focus()
        trigger.press('Enter')
        expect(self.ui('.detail h1')).to_be_visible()
        self.ui('#back').click()
        expect(self.ui('[data-post="p1"] .post-main')).to_be_focused()

    def test_17_search_waits_for_ime_commit(self):
        search = self.ui('#search')
        search.focus()
        original = search.element_handle()
        self.page.clock.install()
        search.dispatch_event('compositionstart')
        search.evaluate("""node => {
            node.value = '图书馆';
            node.dispatchEvent(new InputEvent('input', {
                bubbles: true, data: '图书馆', isComposing: true
            }));
        }""")
        self.page.clock.fast_forward(500)
        self.assertTrue(original.evaluate('node => node.isConnected'))
        expect(self.ui('[data-post]')).to_have_count(18)
        search.dispatch_event('compositionend', {'data': '图书馆'})
        self.page.clock.fast_forward(500)
        expect(self.ui('[data-post]')).to_have_count(1)
        expect(search).to_have_value('图书馆')
        expect(search).to_be_focused()

    def test_18_report_window_rejects_at_capacity_then_accepts_expired_history(self):
        now = self.page.evaluate('Date.now()')
        reports = [
            {'id': f'fixture{index}', 'postId': 'p2', 'reason': '测试',
             'status': 'dismissed', 'createdAt': now}
            for index in range(3)
        ]
        self.write(REPORTS, reports)
        self.page.reload()
        self.ui('[data-report="p1"]').click()
        expect(self.ui('#report-form button[type="submit"]')).to_be_disabled()
        expect(self.ui('#report-notice')).to_contain_text('操作较频繁')
        self.assertEqual(self.read(REPORTS), reports)
        for report in reports:
            report['createdAt'] = now - 601_000
        self.write(REPORTS, reports)
        self.page.reload()
        self.submit_report()
        self.assertEqual(self.read(REPORTS)[0]['status'], 'pending')
        self.assertEqual(len(self.read(REPORTS)), 4)

    def test_19_content_hide_handles_reports_and_preserves_favorite_for_restore(self):
        self.ui('[data-favorite="p1"]').click()
        self.submit_report()
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="content"]').click()
        self.ui('[data-content-toggle="p1"]').click()
        self.assertEqual(self.read(REPORTS)[0]['status'], 'actioned')
        self.ui('#mod-back').click()
        self.ui('button[data-filter="我的收藏"]').click()
        expect(self.ui('[data-post]')).to_have_count(0)
        self.assertEqual(self.read(FAVORITES), ['p1'])
        self.ui('#moderator-entry').click()
        self.ui('[data-report-restore="p1"]').click()
        self.assertEqual(self.read(REPORTS)[0]['status'], 'restored')
        self.ui('#mod-back').click()
        expect(self.ui('[data-post="p1"]')).to_be_visible()


    def test_20_compose_preselects_board_and_updates_its_guidance(self):
        self.ui('button[data-filter="失物招领"]').click()
        self.ui('#new-post').click()
        expect(self.ui('#board')).to_have_value('失物招领')
        expect(self.ui('#board-hint')).to_contain_text('避免公开联系方式')
        self.ui('#board').select_option('通知公告')
        expect(self.ui('#board-hint')).to_contain_text('学校官方通知')

    def test_21_search_refresh_preserves_input_node_and_does_not_steal_focus(self):
        search = self.ui('#search')
        original = search.element_handle()
        self.page.clock.install()
        search.fill('图书馆')
        self.ui('#new-post').focus()
        self.page.clock.fast_forward(500)
        expect(self.ui('[data-post]')).to_have_count(1)
        expect(self.ui('#new-post')).to_be_focused()
        self.assertTrue(original.evaluate('node => node.isConnected'))

    def test_22_double_click_favorites_without_opening_detail(self):
        self.ui('[data-post="p1"] .post-main').dblclick()
        expect(self.ui('[data-favorite="p1"]')).to_have_attribute('aria-pressed', 'true')
        expect(self.ui('#search')).to_be_visible()
        self.assertEqual(self.read(FAVORITES), ['p1'])

    def test_23_long_press_reveals_keyboard_operable_menu(self):
        self.page.clock.install()
        post = self.ui('[data-post="p1"] .post-main')
        menu = self.ui('[data-actions="p1"]')
        post.dispatch_event('pointerdown', {'pointerType': 'touch',
                                            'clientX': 100, 'clientY': 100})
        self.page.clock.fast_forward(600)
        expect(menu).to_have_attribute('aria-expanded', 'true')
        expect(self.ui('[data-quick-favorite="p1"]')).to_be_focused()
        post.dispatch_event('pointerup', {'pointerType': 'touch',
                                          'clientX': 100, 'clientY': 100})
        self.ui('[data-quick-close="p1"]').press('Enter')
        expect(menu).to_have_attribute('aria-expanded', 'false')
        expect(menu).to_be_focused()

    def test_24_horizontal_gestures_select_the_expected_action(self):
        def swipe(end_x):
            post = self.ui('[data-post="p1"] .post-main')
            post.dispatch_event('pointerdown', {'pointerType': 'touch',
                                                'clientX': 100, 'clientY': 100})
            post.dispatch_event('pointermove', {'pointerType': 'touch',
                                                'clientX': end_x, 'clientY': 105})
            post.dispatch_event('pointerup', {'pointerType': 'touch',
                                              'clientX': end_x, 'clientY': 105})

        swipe(180)
        self.assertEqual(self.read(FAVORITES), ['p1'])
        swipe(20)
        expect(self.ui('#report-form')).to_be_visible()
        self.ui('#cancel').click()
        expect(self.ui('[data-post="p1"] .post-main')).to_be_focused()

    def test_25_full_post_capacity_supports_search_and_preserves_storage(self):
        seed = self.read(POSTS)[0]
        posts = [{**seed, 'id': f'capacity-{index}', 'title': f'容量样例 {index:03d}'}
                 for index in range(500)]
        self.write(POSTS, posts)
        self.page.reload()
        expect(self.ui('[data-post]')).to_have_count(20)
        expect(self.ui('#load-more')).to_be_visible()
        self.ui('#load-more').click()
        expect(self.ui('[data-post]')).to_have_count(40)
        self.ui('#search').fill('容量样例 499')
        expect(self.ui('[data-post]')).to_have_count(1)
        self.ui('#new-post').click()
        self.ui('#post-title').fill('超过上限的帖子')
        self.ui('#post-body').fill('本条内容应被拒绝')
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('#compose-notice')).to_contain_text('500')
        expect(self.ui('#post-title')).to_have_value('超过上限的帖子')
        self.assertEqual(self.read(POSTS), posts)


    def test_26_compose_draft_survives_navigation_and_clears_after_success(self):
        self.ui('#new-post').click()
        self.ui('#post-title').fill('暂存的讨论')
        self.ui('#post-body').fill('返回后继续编辑')
        self.ui('#anonymous').check()
        self.ui('#cancel').click()
        self.ui('#new-post').click()
        expect(self.ui('#post-title')).to_have_value('暂存的讨论')
        expect(self.ui('#post-body')).to_have_value('返回后继续编辑')
        expect(self.ui('#anonymous')).to_be_checked()
        self.ui('#compose-form button[type="submit"]').click()
        self.ui('#back').click()
        self.ui('#new-post').click()
        expect(self.ui('#post-title')).to_have_value('')

    def test_27_reply_draft_survives_navigation_and_clears_after_success(self):
        self.ui('[data-open="p1"]').click()
        self.ui('#reply-button').click()
        self.ui('#reply-body').fill('未完成的回复')
        self.ui('#reply-anonymous').check()
        self.ui('#back').click()
        self.ui('[data-open="p1"]').click()
        expect(self.ui('#reply-body')).to_be_visible()
        expect(self.ui('#reply-body')).to_have_value('未完成的回复')
        expect(self.ui('#reply-anonymous')).to_be_checked()
        self.ui('#reply-form button[type="submit"]').click()
        self.ui('#reply-button').click()
        expect(self.ui('#reply-body')).to_have_value('')

    def test_28_escape_closes_menu_and_returns_focus(self):
        self.ui('[data-actions="p1"]').click()
        expect(self.ui('[data-quick-favorite="p1"]')).to_be_focused()
        self.ui('[data-quick-favorite="p1"]').press('Escape')
        expect(self.ui('[data-actions="p1"]')).to_have_attribute('aria-expanded', 'false')
        expect(self.ui('[data-actions="p1"]')).to_be_focused()

    def test_29_mobile_controls_have_44_pixel_touch_height(self):
        self.page.set_viewport_size({'width':390, 'height':844})
        for selector in ('#new-post', '[data-favorite="p1"]', '[data-report="p1"]', '#moderator-entry'):
            self.assertGreaterEqual(self.ui(selector).bounding_box()['height'], 44)
        self.ui('#new-post').click()
        self.assertGreaterEqual(self.ui('#cancel').bounding_box()['height'], 44)


    def test_30_each_board_has_two_scenarios(self):
        posts = self.read(POSTS)
        self.assertEqual(len({post['id'] for post in posts}), 18)
        for board in {post['board'] for post in posts}:
            self.ui(f'button[data-filter="{board}"]').click()
            expect(self.ui('[data-post]')).to_have_count(2)

    def test_31_sample_add_preserves_custom_posts_and_is_idempotent(self):
        original = self.read(POSTS)
        custom = {**original[0], 'id':'custom-local', 'title':'自己的讨论'}
        self.write(POSTS, original[:3] + [custom])
        self.page.reload()
        self.ui('#sample-add').click()
        expect(self.ui('[data-post]')).to_have_count(19)
        self.assertIn(custom, self.read(POSTS))
        saved = self.read(POSTS)
        self.ui('#sample-add').click()
        self.assertEqual(self.read(POSTS), saved)
        self.page.reload()
        expect(self.ui('[data-post]')).to_have_count(19)

    def test_32_sample_write_failure_can_retry(self):
        original = self.read(POSTS)[:3]
        self.write(POSTS, original)
        self.page.reload()
        self.fail_write(POSTS)
        self.ui('#sample-add').click()
        expect(self.ui('#toast')).to_contain_text('未保存')
        self.assertEqual(self.read(POSTS), original)
        expect(self.ui('[data-post]')).to_have_count(3)
        self.ui('#sample-add').click()
        expect(self.ui('[data-post]')).to_have_count(18)

    def test_33_user_markup_is_literal_text(self):
        title = '<b id="sample-markup">标题</b>'
        self.compose(title, '<img data-probe="sample" src="missing">')
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('.detail h1')).to_have_text(title)
        expect(self.ui('#sample-markup')).to_have_count(0)
        expect(self.ui('[data-probe="sample"]')).to_have_count(0)

    def test_34_anonymous_sample_numbers_are_unique_and_stable(self):
        def numbers(posts):
            return [r['anonymousNumber'] for p in posts for r in [p, *p['replies']] if r.get('anonymous')]
        before = numbers(self.read(POSTS))
        self.assertGreaterEqual(len(before), 4)
        self.assertEqual(len(set(before)), len(before))
        self.page.reload()
        self.assertEqual(numbers(self.read(POSTS)), before)

    def test_35_whitespace_query_matches_all_samples(self):
        self.ui('#search').fill('   ')
        expect(self.ui('[data-post]')).to_have_count(18)
        self.ui('#clear-search').click()
        expect(self.ui('#search')).to_have_value('')

    def test_36_empty_list_accepts_examples_only_when_requested(self):
        self.write(POSTS, [])
        self.page.reload()
        expect(self.ui('[data-post]')).to_have_count(0)
        self.ui('#sample-add').click()
        expect(self.ui('[data-post]')).to_have_count(18)
        self.assertEqual(len(self.read(POSTS)), 18)

    def test_37_pointer_cancel_does_not_trigger_a_gesture_action(self):
        post = self.ui('[data-post="p1"] .post-main')
        post.dispatch_event('pointerdown', {'pointerType':'touch', 'clientX':100, 'clientY':100})
        post.dispatch_event('pointermove', {'pointerType':'touch', 'clientX':180, 'clientY':100})
        post.dispatch_event('pointercancel', {'pointerType':'touch'})
        self.page.clock.install()
        self.page.clock.fast_forward(700)
        expect(self.ui('[data-actions="p1"]')).to_have_attribute('aria-expanded', 'false')
        expect(self.ui('#report-form')).to_have_count(0)
        self.assertFalse(self.read(FAVORITES))

    def test_38_vertical_scroll_and_short_swipe_do_not_favorite_or_report(self):
        post = self.ui('[data-post="p1"] .post-main')
        post.dispatch_event('pointerdown', {'pointerType':'touch', 'clientX':100, 'clientY':100})
        post.dispatch_event('pointermove', {'pointerType':'touch', 'clientX':106, 'clientY':180})
        post.dispatch_event('pointerup', {'pointerType':'touch', 'clientX':106, 'clientY':180})
        post.dispatch_event('pointerdown', {'pointerType':'touch', 'clientX':100, 'clientY':100})
        post.dispatch_event('pointermove', {'pointerType':'touch', 'clientX':150, 'clientY':100})
        post.dispatch_event('pointerup', {'pointerType':'touch', 'clientX':150, 'clientY':100})
        expect(self.ui('#report-form')).to_have_count(0)
        self.assertFalse(self.read(FAVORITES))

    def test_39_dismissing_report_write_failure_keeps_pending_state(self):
        self.submit_report()
        original = self.read(REPORTS)
        self.ui('#moderator-entry').click()
        self.fail_write(REPORTS)
        self.ui('[data-report-dismiss]').click()
        expect(self.ui('#toast')).to_contain_text('举报状态未更改')
        expect(self.ui('.mod-item .badge')).to_have_text('待处理')
        self.assertEqual(self.read(REPORTS), original)
        self.ui('[data-report-dismiss]').click()
        expect(self.ui('.mod-item .badge')).to_have_text('已驳回')
        self.assertEqual(self.read(REPORTS)[0]['status'], 'dismissed')

    def test_40_category_manager_counts_match_seed_and_added_custom_post(self):
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="categories"]').click()
        rows = self.ui('.manager-table tbody tr')
        expect(rows).to_have_count(9)
        self.assertEqual([row.locator('td').nth(2).inner_text() for row in rows.all()], ['2'] * 9)
        self.ui('#mod-back').click()
        self.compose('场景数量回归', '计数应跟随所选分类。', '问答互助')
        self.ui('#compose-form button[type="submit"]').click()
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="categories"]').click()
        question_row = self.ui('.manager-table tbody tr').filter(has_text='问答互助')
        expect(question_row.locator('td').nth(2)).to_have_text('3')

    def test_41_visible_buttons_and_post_links_have_accessible_names(self):
        def assert_named_controls():
            missing = self.page.evaluate("""() => [...document.querySelectorAll('button,[role="link"]')]
                .filter(el => el.getClientRects().length &&
                  !(el.getAttribute('aria-label') || el.innerText || '').trim())
                .map(el => el.outerHTML.slice(0, 160))""")
            self.assertEqual(missing, [])

        assert_named_controls()
        self.ui('#moderator-entry').click()
        assert_named_controls()
        self.ui('[data-mod-view="content"]').click()
        assert_named_controls()
        self.ui('[data-mod-view="categories"]').click()
        assert_named_controls()

    def test_42_forms_keep_associated_labels_and_live_validation_feedback(self):
        def assert_form_fields_labeled():
            missing = self.page.evaluate("""() => [...document.querySelectorAll('input,textarea,select')]
                .filter(el => el.getClientRects().length &&
                  !(el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')))
                .map(el => el.outerHTML.slice(0, 160))""")
            self.assertEqual(missing, [])

        self.ui('#new-post').click()
        assert_form_fields_labeled()
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('#compose-notice')).to_have_attribute('role', 'status')
        expect(self.ui('#compose-notice')).to_contain_text('请填写标题和正文')
        self.ui('#cancel').click()
        self.ui('[data-open="p1"]').click()
        self.ui('#reply-button').click()
        assert_form_fields_labeled()
        self.ui('#reply-form button[type="submit"]').click()
        expect(self.ui('#reply-notice')).to_have_attribute('role', 'status')
        self.ui('#back').click()
        self.ui('[data-report="p1"]').click()
        assert_form_fields_labeled()

    def test_43_anonymous_label_follows_account_and_local_day(self):
        self.compose('A 的匿名帖子', '当天同一账号应同号', anonymous=True)
        self.ui('#compose-form button[type="submit"]').click()
        first_id = self.read(POSTS)[0]['id']
        first = self.read(POSTS)[0]['anonymousNumber']
        self.reply('A 的匿名回复', anonymous=True)
        self.assertEqual(self.read(POSTS)[0]['replies'][-1]['anonymousNumber'], first)
        self.ui('#account-switch').select_option('student-b')
        self.compose('B 的匿名帖子', '不同账号应分开', anonymous=True)
        self.ui('#compose-form button[type="submit"]').click()
        second = self.read(POSTS)[0]['anonymousNumber']
        self.assertNotEqual(second, first)
        self.ui('#account-switch').select_option('student-a')
        self.page.reload()
        expect(self.ui('#account-switch')).to_have_value('student-a')
        self.ui(f'[data-open="{first_id}"]').click()
        expect(self.ui('.detail .meta').first).to_contain_text(f'匿名 #{first}')
        expect(self.ui('.reply').last).to_contain_text(f'匿名 #{first}')

    def test_44_top_ten_uses_seven_day_window_and_ordered_tiebreakers(self):
        original = self.read(POSTS)[0]
        now = self.page.evaluate('Date.now()')
        posts = [{**original, 'id':f'rank-{index:02d}', 'title':f'榜单 {index:02d}',
                  'createdAt':now - 86_400_000, 'replies':[], 'hidden':False}
                 for index in range(12)]
        posts[1]['replies'] = [{'author':'测试', 'body':'有效回复'}] * 2
        posts.extend([
            {**posts[0], 'id':'rank-hidden', 'hidden':True, 'replies':posts[1]['replies'] * 2},
            {**posts[0], 'id':'rank-old', 'createdAt':now - 7 * 86_400_000 - 1,
             'replies':posts[1]['replies'] * 2},
            {**posts[0], 'id':'rank-future', 'createdAt':now + 1_000_000,
             'replies':posts[1]['replies'] * 2},
        ])
        self.write(POSTS, posts)
        self.page.reload()
        self.ui('button[data-filter="十大讨论榜"]').click()
        ids = self.ui('[data-post]').evaluate_all('(items) => items.map(item => item.dataset.post)')
        self.assertEqual(ids, ['rank-01'] + [f'rank-{index:02d}' for index in range(11, 2, -1)])

    def test_45_search_matches_multiple_terms_and_reply_text(self):
        self.ui('#search').fill('图书馆 九点')
        expect(self.ui('[data-post]')).to_have_count(1)
        expect(self.ui('[data-post="p1"]')).to_be_visible()
        self.ui('#search').fill('图书馆 不存在的词')
        expect(self.ui('[data-post]')).to_have_count(0)

    def test_46_owner_edit_and_floor_quote_keep_content_consistent(self):
        self.compose('编辑前标题', '编辑前正文')
        self.ui('#compose-form button[type="submit"]').click()
        post_id = self.read(POSTS)[0]['id']
        self.reply('第一楼原文')
        self.ui('[data-edit-reply="0"]').click()
        self.ui('[data-edit-reply-form] textarea').fill('第一楼更新')
        self.ui('[data-edit-reply-form] button[type="submit"]').click()
        expect(self.ui('.reply').first).to_contain_text('第一楼更新')
        self.ui('[data-quote-reply="0"]').click()
        expect(self.ui('#reply-quote-context')).to_contain_text('第一楼更新')
        self.ui('#reply-body').fill('楼内引用后的回复')
        self.ui('#reply-form button[type="submit"]').click()
        expect(self.ui('.reply').last.locator('q')).to_have_text('第一楼更新')
        self.ui('#edit-post-button').click()
        self.ui('#edit-post-title').fill('编辑后标题')
        self.ui('#edit-post-body').fill('编辑后正文')
        self.ui('#edit-post-form button[type="submit"]').click()
        expect(self.ui('.detail h1')).to_have_text('编辑后标题')
        self.ui('#account-switch').select_option('student-b')
        self.ui(f'[data-open="{post_id}"]').click()
        expect(self.ui('#edit-post-button')).to_have_count(0)
        expect(self.ui('[data-edit-reply]')).to_have_count(0)

    def test_47_poll_votes_can_change_and_survive_reload(self):
        self.compose('周末活动投票', '请选择一个时间')
        self.ui('#add-poll').check()
        self.ui('#poll-question').fill('哪天活动？')
        self.ui('#poll-options').fill('周六\n周日')
        self.ui('#compose-form button[type="submit"]').click()
        post_id = self.read(POSTS)[0]['id']
        self.ui('[data-vote="o1"]').click()
        expect(self.ui('[data-vote="o1"]')).to_contain_text('1')
        self.ui('#account-switch').select_option('student-b')
        self.ui(f'[data-open="{post_id}"]').click()
        self.ui('[data-vote="o2"]').click()
        self.ui('[data-vote="o1"]').click()
        expect(self.ui('[data-vote="o1"]')).to_contain_text('2')
        self.page.reload()
        self.ui(f'[data-open="{post_id}"]').click()
        self.assertEqual(self.read(POSTS)[0]['poll']['votes'],
                         {'student-a':'o1','student-b':'o1'})

    def test_48_reactions_are_mutually_exclusive_per_account(self):
        self.open_details()
        self.ui('[data-react="up"]').click()
        expect(self.ui('[data-react="up"]')).to_have_attribute('aria-pressed', 'true')
        self.ui('[data-react="down"]').click()
        expect(self.ui('[data-react="up"]')).to_contain_text('0')
        expect(self.ui('[data-react="down"]')).to_contain_text('1')
        self.ui('[data-react="down"]').click()
        expect(self.ui('[data-react="down"]')).to_contain_text('0')
        self.assertEqual(self.read(POSTS)[0]['reactions'], {})

    def test_49_gift_points_preserves_ledger_and_failed_write(self):
        self.compose('积分赠送目标', '非匿名发布方便确认收款账号')
        self.ui('#compose-form button[type="submit"]').click()
        post_id = self.read(POSTS)[0]['id']
        self.ui('#account-switch').select_option('student-b')
        self.ui(f'[data-open="{post_id}"]').click()
        original_points = self.read('campus-bbs-prototype-points')
        self.fail_write('campus-bbs-prototype-points')
        self.ui('#gift-amount').fill('5')
        self.ui('#gift-form button[type="submit"]').click()
        expect(self.ui('#gift-notice')).to_contain_text('未保存')
        self.assertEqual(self.read('campus-bbs-prototype-points'), original_points)
        self.ui('#gift-form button[type="submit"]').click()
        points = self.read('campus-bbs-prototype-points')
        self.assertEqual(points['balances'], {'student-a':27, 'student-b':15})
        self.assertEqual(sum(item['delta'] for item in points['ledger']), 2)
        self.assertEqual(len(points['ledger']), 3)
        expect(self.ui('#point-balance')).to_contain_text('15')
        self.page.reload()
        self.ui(f'[data-open="{post_id}"]').click()
        expect(self.ui('#point-balance')).to_contain_text('15')

    def test_50_item_listing_status_and_tutorial_kind(self):
        self.ui('#new-post').click()
        self.ui('#post-kind').select_option('item')
        expect(self.ui('#board')).to_have_value('二手闲置')
        self.ui('#item-intent').select_option('转让')
        self.ui('#post-title').fill('转让闲置台灯')
        self.ui('#post-body').fill('仅在公共区域当面检查')
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('.detail')).to_contain_text('转让 · 进行中')
        self.ui('#item-status').click()
        expect(self.ui('.detail')).to_contain_text('已完成')
        self.page.reload()
        self.ui('[data-post]').first.locator('[data-open]').click()
        expect(self.ui('.detail')).to_contain_text('已完成')
        self.ui('#back').click()
        self.ui('#new-post').click()
        self.ui('#post-kind').select_option('tutorial')
        expect(self.ui('#board')).to_have_value('问答互助')
        self.ui('#post-title').fill('打印报告教程')
        self.ui('#post-body').fill('第一步：检查页码。第二步：预览。')
        self.ui('#compose-form button[type="submit"]').click()
        expect(self.ui('.detail')).to_contain_text('校园教程')

    def test_51_live_room_updates_from_another_browser_tab(self):
        self.ui('#new-post').click()
        self.ui('#post-kind').select_option('sports')
        self.ui('#post-title').fill('校园决赛观赛楼')
        self.ui('#post-body').fill('请友善交流比赛内容')
        self.ui('#compose-form button[type="submit"]').click()
        post_id = self.read(POSTS)[0]['id']
        expect(self.ui('.detail')).to_contain_text('观赛评论楼')
        second = self.page.context.new_page()
        second.goto(self.url)
        second.locator(f'[data-open="{post_id}"]').click()
        second.locator('#reply-button').click()
        second.locator('#reply-body').fill('同浏览器另一标签页的现场评论')
        second.locator('#reply-form button[type="submit"]').click()
        expect(self.ui('.reply').last).to_contain_text('另一标签页的现场评论')

    def test_52_publish_reply_awards_and_goal_support_have_receipts(self):
        self.compose('积分流水案例', '一次发帖、一次回复')
        self.ui('#compose-form button[type="submit"]').click()
        self.reply('回复应增加一分')
        self.ui('#back').click()
        self.ui('#points-entry').click()
        expect(self.ui('.detail')).to_contain_text('当前 23 分')
        self.ui('[data-support-goal="library-books"]').click()
        expect(self.ui('.detail')).to_contain_text('已汇集 1 分')
        expect(self.ui('.detail')).to_contain_text('当前 22 分')
        points = self.read('campus-bbs-prototype-points')
        self.assertEqual(len(points['ledger']), 3)
        self.assertEqual(len(points['receipts']), 3)
        self.page.reload()
        self.ui('#points-entry').click()
        expect(self.ui('.detail')).to_contain_text('当前 22 分')

    def test_53_manager_mute_blocks_writes_but_preserves_read_and_appeal(self):
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="accounts"]').click()
        self.ui('[data-account-reason="student-a"]').fill('重复骚扰')
        self.ui('[data-account-mute="student-a"]').click()
        expect(self.ui('[data-account-restore="student-a"]')).to_be_visible()
        self.assertEqual(self.read('campus-bbs-prototype-account-controls')['history'][0]['reason'], '重复骚扰')
        self.ui('#mod-back').click()
        expect(self.ui('#new-post')).to_be_disabled()
        expect(self.ui('.role-note')).to_contain_text('重复骚扰')
        self.page.reload()
        expect(self.ui('#new-post')).to_be_disabled()
        self.ui('#new-post').evaluate('(button) => {button.disabled = false; button.click()}')
        expect(self.ui('#compose-form')).to_have_count(0)
        self.ui('[data-open="p1"]').click()
        expect(self.ui('[data-react="up"]')).to_be_disabled()
        expect(self.ui('#reply-button')).to_be_disabled()
        expect(self.ui('#detail-report')).to_be_enabled()
        self.ui('#detail-report').click()
        expect(self.ui('#report-form')).to_be_visible()
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="accounts"]').click()
        self.ui('[data-account-restore="student-a"]').click()
        self.ui('#mod-back').click()
        expect(self.ui('#new-post')).to_be_enabled()
        self.assertEqual([item['action'] for item in self.read('campus-bbs-prototype-account-controls')['history']],
                         ['muted', 'restored'])

    def test_54_account_status_write_failure_and_corrupt_data_recover(self):
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="accounts"]').click()
        self.ui('[data-account-reason="student-a"]').fill('原因')
        self.fail_write('campus-bbs-prototype-account-controls')
        self.ui('[data-account-mute="student-a"]').click()
        expect(self.ui('#account-admin-notice')).to_contain_text('均未更改')
        expect(self.ui('[data-account-mute="student-a"]')).to_be_visible()
        self.assertIsNone(self.page.evaluate("localStorage.getItem('campus-bbs-prototype-account-controls')"))
        self.page.evaluate("localStorage.setItem('campus-bbs-prototype-account-controls', '{broken')")
        self.page.reload()
        expect(self.ui('#new-post')).to_be_enabled()
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="accounts"]').click()
        expect(self.ui('[data-account-mute="student-a"]')).to_be_visible()

    def test_55_top_ten_reserves_technology_life_and_literature_slots(self):
        template = self.read(POSTS)[0]
        now = self.page.evaluate('Date.now()')
        ranked = []
        for board, prefix, count in [('科技前沿', 'tech', 5), ('校园生活', 'life', 6),
                                     ('文学艺术', 'literature', 5)]:
            for index in range(count):
                ranked.append({**template, 'id': f'{prefix}-{index}', 'board': board,
                               'title': f'{board}讨论{index}', 'createdAt': now - 10_000,
                               'replies': [{'author': '测试', 'body': '有效回复'}] * (count - index)})
        self.write(POSTS, ranked)
        self.page.reload()
        self.ui('button[data-filter="十大讨论榜"]').click()
        self.assertEqual(self.ui('[data-post]').evaluate_all('(items) => items.map(item => item.dataset.post)'),
                         ['tech-0','tech-1','tech-2','life-0','life-1','life-2','life-3',
                          'literature-0','literature-1','literature-2'])
        self.assertEqual(self.ui('.rank-lane-title').all_inner_texts(),
                         ['科技与学术 · 3', '校园生活 · 4', '文学与社群 · 3'])

    def test_56_search_highlights_matched_keywords(self):
        self.ui('#search').fill('图书馆')
        marks = self.ui('[data-post] mark')
        expect(marks.first).to_be_visible()
        expect(marks.first).to_have_text('图书馆')
        # Clearing the query removes the temporary highlight wrappers.
        self.ui('#search').fill('')
        expect(self.ui('mark')).to_have_count(0)

    def test_57_sort_orders_feed_by_reply_count_and_recency(self):
        template = self.read(POSTS)[0]
        now = self.page.evaluate('Date.now()')
        posts = [
            {**template, 'id': 'sort-a', 'title': '最新但零回复', 'createdAt': now - 1_000, 'replies': []},
            {**template, 'id': 'sort-b', 'title': '较早但多回复', 'createdAt': now - 20_000,
             'replies': [{'author': '测试', 'body': '有效回复'}] * 3},
            {**template, 'id': 'sort-c', 'title': '中间时间', 'createdAt': now - 10_000, 'replies': []},
        ]
        self.write(POSTS, posts)
        self.page.reload()
        ids = self.ui('[data-post]').evaluate_all('(items) => items.map(i => i.dataset.post)')
        self.assertEqual(ids, ['sort-a', 'sort-c', 'sort-b'])
        self.ui('[data-sort="最热"]').click()
        ids = self.ui('[data-post]').evaluate_all('(items) => items.map(i => i.dataset.post)')
        self.assertEqual(ids, ['sort-b', 'sort-a', 'sort-c'])
        self.ui('[data-sort="最新"]').click()
        ids = self.ui('[data-post]').evaluate_all('(items) => items.map(i => i.dataset.post)')
        self.assertEqual(ids, ['sort-a', 'sort-c', 'sort-b'])

    def test_58_edited_post_shows_edited_marker_in_feed_and_detail(self):
        self.compose('原始标题', '原始正文')
        self.ui('#compose-form button[type="submit"]').click()
        post_id = self.read(POSTS)[0]['id']
        # Submitting the compose form already lands on the new post's detail page.
        self.ui('#edit-post-button').click()
        self.ui('#edit-post-title').fill('更新后的标题')
        self.ui('#edit-post-body').fill('更新后的正文')
        self.ui('#edit-post-form button[type="submit"]').click()
        expect(self.ui('.detail .meta')).to_contain_text('已编辑')
        self.ui('#back').click()
        expect(self.ui(f'[data-post="{post_id}"] .post-byline')).to_contain_text('已编辑')

    def test_59_moderator_pin_feature_delete_and_restore(self):
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="content"]').click()
        self.ui('[data-content-pin="p1"]').click()
        expect(self.ui('[data-content-pin="p1"]')).to_have_text('取消置顶')
        self.ui('[data-content-feature="p1"]').click()
        expect(self.ui('[data-content-feature="p1"]')).to_have_text('取消精华')
        self.ui('[data-content-delete="p1"]').click()
        expect(self.ui('[data-content-delete="p1"]')).to_have_text('恢复')
        self.ui('#mod-back').click()
        expect(self.ui('[data-post="p1"]')).to_have_count(0)
        # Restore the deleted post and confirm it comes back; it stays pinned + featured.
        self.ui('#moderator-entry').click()
        self.ui('[data-mod-view="content"]').click()
        self.ui('[data-content-delete="p1"]').click()
        self.ui('#mod-back').click()
        expect(self.ui('[data-post="p1"]')).to_have_count(1)
        expect(self.ui('[data-post="p1"] .post-flag.pin')).to_have_text('置顶')
        expect(self.ui('[data-post="p1"] .post-flag.feature')).to_have_text('精华')
        # A pinned post is shown before newer unpinned posts.
        self.assertEqual(self.ui('[data-post]').first.get_attribute('data-post'), 'p1')

    def test_60_refresh_reads_storage_and_rate_limits_rapid_clicks(self):
        first_id = self.ui('[data-post]').first.get_attribute('data-post')
        self.page.evaluate("""(id) => {
            const key = 'campus-bbs-prototype-posts';
            const posts = JSON.parse(localStorage.getItem(key));
            posts.find((p) => p.id === id).title = '外部写入的新标题';
            localStorage.setItem(key, JSON.stringify(posts));
        }""", first_id)
        self.ui('#refresh-feed').click()
        expect(self.ui(f'[data-post="{first_id}"] h3')).to_contain_text('外部写入的新标题')
        # The refresh button enters a cooldown and re-enables after a few seconds.
        expect(self.ui('#refresh-feed')).to_be_disabled()
        expect(self.ui('#refresh-feed')).to_contain_text('请稍候')
        expect(self.ui('#refresh-feed')).to_be_enabled(timeout=5000)

    def test_61_demo_console_guides_and_resets_local_prototype_state(self):
        self.ui('#demo-entry').click()
        expect(self.ui('h1.title')).to_have_text('演示控制台')
        expect(self.ui('.mod-intro')).to_contain_text('localStorage')
        self.ui('[data-demo-go="accounts"]').click()
        expect(self.ui('[data-mod-view="accounts"]')).to_have_attribute('aria-pressed', 'true')
        self.ui('#demo-entry').click()
        self.ui('#demo-reset').click()
        expect(self.ui('#search')).to_be_visible()
        expect(self.ui('[data-post]')).to_have_count(18)
        self.assertIsNone(self.read(REPORTS))
        self.assertIsNone(self.read('campus-bbs-prototype-favorites'))

    def test_62_posts_and_replies_show_machine_readable_times(self):
        self.ui('[data-open="p1"]').click()
        expect(self.ui('.detail time')).to_have_count(2)
        self.assertRegex(self.ui('.detail time').first.get_attribute('datetime'), r'.+T.+Z')
        expect(self.ui('.reply .meta time')).to_have_count(1)
        self.assertRegex(self.ui('.reply .meta time').get_attribute('datetime'), r'.+T.+Z')

    def test_63_moderation_actions_leave_auditable_events(self):
        self.submit_report()
        self.ui('#moderator-entry').click()
        self.ui('[data-report-hide="p1"]').click()
        self.ui('[data-mod-view="content"]').click()
        self.ui('[data-content-toggle="p1"]').click()
        events = self.read(AUDIT)
        actions = [event['action'] for event in events]
        self.assertIn('content.hidden', actions)
        self.assertIn('content.restored', actions)
        self.assertTrue(all(event['targetType'] == 'post' for event in events))
        self.assertTrue(all(event['result'] == 'success' for event in events))

    def test_64_content_actions_leave_auditable_events(self):
        self.compose('审计回归帖子', '审计事件应记录内容创建。', '课程交流')
        self.ui('#compose-form button[type="submit"]').click()
        post_id = self.read(POSTS)[0]['id']
        self.reply('审计回归回复。')
        events = self.read(AUDIT)
        actions = [event['action'] for event in events]
        self.assertIn('post.created', actions)
        self.assertIn('reply.created', actions)
        self.assertIn(post_id, [event['targetId'] for event in events])

    def test_65_interactions_leave_auditable_events(self):
        self.ui('[data-open="p1"]').click()
        self.ui('#detail-favorite').click()
        self.ui('[data-react="up"]').click()
        events = self.read(AUDIT)
        actions = [event['action'] for event in events]
        self.assertIn('favorite.added', actions)
        self.assertIn('reaction.up', actions)
        self.assertTrue(all(event['targetType'] == 'post' for event in events))

    def test_66_failed_moderation_leaves_failed_audit_event(self):
        self.submit_report()
        self.ui('#moderator-entry').click()
        self.fail_write(REPORTS)
        self.ui('[data-report-dismiss]').click()
        events = self.read(AUDIT)
        self.assertTrue(any(event['action'] == 'report.dismissed' and event['result'] == 'failed'
                            for event in events))

    def test_67_audit_log_can_be_exported(self):
        self.submit_report()
        self.ui('#moderator-entry').click()
        self.ui('details.help summary').click()
        with self.page.expect_download() as download_info:
            self.ui('#audit-export').click()
        download = download_info.value
        self.assertEqual(download.suggested_filename, 'campus-bbs-audit.json')
        self.assertTrue(any(event['action'] == 'audit.exported' for event in self.read(AUDIT)))

    def test_68_audit_log_can_filter_failed_events(self):
        self.submit_report()
        self.ui('#moderator-entry').click()
        self.fail_write(REPORTS)
        self.ui('[data-report-dismiss]').click()
        self.ui('details.help summary').click()
        self.ui('#audit-result-filter').select_option('failed')
        expect(self.ui('#audit-event-list')).to_contain_text('failed')
        self.assertNotIn('success', self.ui('#audit-event-list').inner_text())
        expect(self.ui('#audit-filter-status')).to_contain_text('显示 1 条记录')


if __name__ == '__main__':
    unittest.main()
