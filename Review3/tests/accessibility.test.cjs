const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const html = readFileSync(join(__dirname, '../../assets/UI原型/index.html'), 'utf8');

test('页面提供跳过链接、主区域和全局状态播报', () => {
  assert.match(html, /class="skip-link"[^>]*href="#app"/);
  assert.match(html, /<main id="app" aria-live="polite">/);
  assert.match(html, /role="status"[\s\S]{0,120}aria-live="polite"/);
});

test('动态表单具备关联 label、长度提示和错误播报钩子', () => {
  assert.match(html, /<label for="search">搜索<\/label>/);
  assert.match(html, /aria-describedby="search-hint"/);
  assert.match(html, /<label for="post-title">标题<\/label>/);
  assert.match(html, /<label for="post-body">正文<\/label>/);
  assert.match(html, /id="compose-notice" class="notice" role="status"/);
  assert.match(html, /id="reply-notice" class="notice" role="status"/);
});

test('交互控件保留键盘和按钮替代路径', () => {
  assert.match(html, /event\.key !== "Escape"/);
  assert.match(html, /data-quick-favorite/);
  assert.match(html, /data-quick-report/);
  assert.match(html, /aria-expanded="false" aria-controls="quick-/);
  assert.match(html, /min-height: 44px/);
});

test('帖子和回复时间使用 machine-readable time 元素', () => {
  assert.match(html, /<time class="post-time" datetime=/);
  assert.match(html, /<time datetime=\"\$\{timeValue\(timestamp\)\}\">/);
});

test('帮助内容说明演示身份、隐私和本地持久化边界', () => {
  assert.match(html, /身份与隐私/);
  assert.match(html, /不是登录或权限验证/);
  assert.match(html, /只保存在当前浏览器/);
  assert.match(html, /每项手势都有按钮替代/);
});

test('举报入口覆盖隐私、骚扰、诈骗和垃圾内容类别', () => {
  assert.match(html, /开盒、人肉或隐私泄露/);
  assert.match(html, /人身攻击或骚扰/);
  assert.match(html, /威胁、诈骗或紧急安全/);
  assert.match(html, /垃圾或重复内容/);
});

test('服务端账号入口覆盖校园注册、账号登录和身份找回', () => {
  assert.match(html, /data-auth-mode="login"/);
  assert.match(html, /data-auth-mode="register"/);
  assert.match(html, /data-auth-mode="reset"/);
  assert.match(html, /\/api\/auth\/register/);
  assert.match(html, /\/api\/auth\/password-reset\/request/);
  assert.match(html, /账号名和密码登录/);
});

test('服务端社交入口覆盖私信、通知和屏蔽操作', () => {
  assert.match(html, /id="server-social"/);
  assert.match(html, /\/api\/account\/messages/);
  assert.match(html, /\/api\/account\/notifications/);
  assert.match(html, /\/api\/account\/blocks/);
});

test('服务端社交页提供会话管理和密码修改入口', () => {
  assert.match(html, /id="session-list"/);
  assert.match(html, /id="revoke-other-sessions"/);
  assert.match(html, /id="password-change-form"/);
  assert.match(html, /\/api\/account\/sessions\/revoke-others/);
  assert.match(html, /\/api\/auth\/password/);
});

test('服务端管理入口覆盖举报、账号治理、申诉和审计', () => {
  assert.match(html, /服务端治理台/);
  assert.match(html, /\/api\/admin\/reports/);
  assert.match(html, /\/api\/admin\/accounts/);
  assert.match(html, /\/api\/admin\/appeals/);
  assert.match(html, /\/api\/admin\/audit/);
});

test('管理员治理台提供完整审计导出入口', () => {
  assert.match(html, /server-audit-export/);
  assert.match(html, /\/api\/admin\/audit\/export/);
});

test('服务端账号区提供个人数据导出和注销确认入口', () => {
  assert.match(html, /id="account-export"/);
  assert.match(html, /id="account-delete-form"/);
  assert.match(html, /\/api\/account\/data/);
  assert.match(html, /confirmUsername/);
});
