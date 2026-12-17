"""Bounded, single-browser interaction soak; run from any directory.

python Review3/tests/browser_soak.py --seconds 60 --output <local-json-path>
Uses a temporary browser context and an ephemeral loopback HTTP port.
"""
import argparse
import functools
import hashlib
import http.server
import json
import math
import platform
import statistics
import subprocess
import threading
import time
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import sync_playwright


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seconds', type=int, default=60)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if not 10 <= args.seconds <= 3600:
        parser.error('--seconds must be between 10 and 3600')
    root = Path(__file__).resolve().parents[2]
    handler = functools.partial(QuietHandler, directory=str(root))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    measurements = {}
    errors = []
    cycles = 0
    result = {'status': 'failed', 'requested_seconds': args.seconds,
              'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
              'prototype_sha256': hashlib.sha256((root / 'assets/UI原型/index.html').read_bytes()).hexdigest(),
              'python': platform.python_version(), 'os': platform.platform(),
              'targets': {'transition_p95_ms': 2000, 'page_errors': 0},
              'target_status': 'exploratory smoke targets, not an approved SLA'}

    def measured(name, operation):
        start = time.perf_counter()
        operation()
        measurements.setdefault(name, []).append((time.perf_counter() - start) * 1000)

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            result['browser'] = browser.version
            context = browser.new_context(viewport={'width': 1280, 'height': 800})
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.set_default_timeout(5000)
            url = f'http://127.0.0.1:{server.server_port}/' + quote('assets/UI原型/index.html')
            measured('initial_load', lambda: page.goto(url, wait_until='load'))
            page.locator('[data-open="p1"]').wait_for()
            initial_posts = page.locator('[data-post]').count()
            result['initial_feed_posts'] = initial_posts
            print(f'Started {args.seconds}s soak on Chromium {browser.version}', flush=True)
            start = time.perf_counter()
            while time.perf_counter() - start < args.seconds:
                def detail():
                    page.locator('[data-open="p1"]').click()
                    page.locator('#reply-button').wait_for()
                measured('open_detail', detail)
                # Toggle twice so a cycle does not accumulate data or favorites.
                measured('favorite_pair', lambda: (
                    page.locator('#detail-favorite').click(),
                    page.locator('#detail-favorite').click()))
                measured('return_home', lambda: (
                    page.locator('#back').click(),
                    page.locator('#search').wait_for()))
                def search():
                    page.locator('#search').fill('图书馆')
                    page.wait_for_function("document.querySelectorAll('[data-post]').length === 1")
                    page.locator('#search').fill('')
                    page.wait_for_function("count => document.querySelectorAll('[data-post]').length === count", arg=initial_posts)
                measured('search_and_clear', search)
                def manager():
                    page.locator('#moderator-entry').click()
                    page.locator('[data-mod-view="content"]').click()
                    page.locator('[data-content-toggle="p1"]').wait_for()
                    page.locator('[data-mod-view="categories"]').click()
                    page.get_by_role('heading', name='管理者工作台').wait_for()
                    page.locator('#mod-back').click()
                    page.locator('#search').wait_for()
                measured('manager_roundtrip', manager)
                cycles += 1
            result['elapsed_seconds'] = round(time.perf_counter() - start, 3)
            result['cycles'] = cycles
            result['final_storage_posts'] = page.evaluate(
                "JSON.parse(localStorage.getItem('campus-bbs-prototype-posts')).length")
            result['final_favorites'] = page.evaluate(
                "JSON.parse(localStorage.getItem('campus-bbs-prototype-favorites')).length")
            result['final_feed_posts'] = page.locator('[data-post]').count()
            result['state_target_met'] = (
                cycles > 0 and not errors and
                result['final_storage_posts'] == result['final_feed_posts'] == initial_posts and
                result['final_favorites'] == 0
            )
            context.close()
            browser.close()
    except Exception as error:
        result['failure'] = str(error)
    finally:
        server.shutdown()
        server.server_close()
        result['page_errors'] = errors
        for name, values in measurements.items():
            ordered = sorted(values)
            measurements[name] = {'count': len(values),
                                  'median_ms': round(statistics.median(values), 2),
                                  'p95_ms': round(ordered[max(0, math.ceil(len(values) * .95) - 1)], 2),
                                  'max_ms': round(max(values), 2)}
        result['measurements'] = measurements
        transitions = {'open_detail', 'favorite_pair', 'return_home',
                       'search_and_clear', 'manager_roundtrip'}
        result['timing_target_met'] = cycles > 0 and all(
            name in measurements and measurements[name]['count'] == cycles and
            measurements[name]['p95_ms'] <= result['targets']['transition_p95_ms']
            for name in transitions
        )
        if result.get('state_target_met') and result['timing_target_met'] and 'failure' not in result:
            result['status'] = 'passed'
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print(json.dumps(result, ensure_ascii=True, indent=2))
    raise SystemExit(0 if result['status'] == 'passed' else 1)


if __name__ == '__main__':
    main()
