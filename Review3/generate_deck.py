"""Generate the final-results Review 3 deck (PPTX) from real screenshots and metrics.

Run: python Review3/generate_deck.py
Output: Review3/Review3-原型与测试-最终成果.pptx

Final-results only: no process/evolution pages. Every feature slide carries a real
screenshot, and test/quality numbers are rendered as native charts.
"""

from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.oxml.ns import qn
from pptx.util import Emu, Inches, Pt

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / 'Review3' / 'screenshots'
OUT = ROOT / 'Review3' / 'Review3-原型与测试-最终成果-v24.pptx'

# Palette
NAVY = RGBColor(0x1F, 0x3A, 0x5F)
BLUE = RGBColor(0x2F, 0x6F, 0xE0)
INK = RGBColor(0x17, 0x2B, 0x3A)
MUTE = RGBColor(0x43, 0x56, 0x6A)
FAINT = RGBColor(0xF4, 0xF6, 0xF9)
LINE = RGBColor(0xD6, 0xDD, 0xE6)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
RED = RGBColor(0xC0, 0x39, 0x2B)

FONT = 'Microsoft YaHei'


def _set_font(run, size=16, bold=False, color=INK):
    run.font.name = FONT
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    rpr = run._r.get_or_add_rPr()
    for tag in ('a:ea', 'a:cs'):
        el = rpr.find(qn(tag))
        if el is None:
            el = rpr.makeelement(qn(tag), {})
            rpr.append(el)
        el.set('typeface', FONT)


def add_text(slide, x, y, w, h, runs, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, wrap=True):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = wrap
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    first = True
    for text, size, bold, color in runs:
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.alignment = align
        r = p.add_run()
        r.text = text
        _set_font(r, size, bold, color)
    return box


def add_rect(slide, x, y, w, h, fill, line=None):
    from pptx.enum.shapes import MSO_SHAPE
    shp = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(0.75)
    shp.shadow.inherit = False
    return shp


def add_image_fit(slide, path, x, y, max_w, max_h):
    img = Image.open(path)
    w, h = img.size
    win, hin = w / 96, h / 96
    ratio = min(max_w / win, max_h / hin)
    w_in, h_in = win * ratio, hin * ratio
    slide.shapes.add_picture(str(path), Inches(x), Inches(y), width=Inches(w_in), height=Inches(h_in))
    return w_in, h_in


def add_image_box(slide, path, x, y, w, h):
    slide.shapes.add_picture(str(path), Inches(x), Inches(y), width=Inches(w), height=Inches(h))


def add_svg(slide, path, x, y, w, h):
    png = path.with_suffix('.png')
    slide.shapes.add_picture(str(png), Inches(x), Inches(y), width=Inches(w), height=Inches(h))


def header(slide, title, subtitle=None):
    add_rect(slide, 0, 0, 13.333, 1.0, NAVY)
    add_text(slide, 0.55, 0.18, 12.2, 0.6, [(title, 24, True, WHITE)])
    if subtitle:
        add_text(slide, 0.55, 0.62, 12.2, 0.3, [(subtitle, 12, False, RGBColor(0xC9, 0xD5, 0xE3))])


def bullets(slide, x, y, w, h, items, size=15):
    lines = []
    for it in items:
        if isinstance(it, tuple):
            lines.append((it[0], it[1], it[2]))
        else:
            lines.append((it, size, False))
    add_text(slide, x, y, w, h, [(('•  ' + t) if not b else ('\u25A0  ' + t), s, b, INK) for t, s, b in lines])


def new_slide(prs):
    return prs.slides.add_slide(prs.slide_layouts[6])  # blank


prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

# ---------------------------------------------------------------- cover
s = new_slide(prs)
add_rect(s, 0, 0, 13.333, 7.5, NAVY)
add_rect(s, 0, 5.6, 13.333, 1.9, RGBColor(0x17, 0x2E, 0x4B))
add_text(s, 0.8, 2.15, 11.7, 1.1, [('校园讨论区', 46, True, WHITE)])
add_text(s, 0.82, 3.35, 11.7, 0.7, [('Review 3 · 原型系统与测试 — 最终成果', 22, False, RGBColor(0xC9, 0xD5, 0xE3))])
add_text(s, 0.82, 6.1, 11.7, 0.4, [('软件工程 · 校园 BBS 小组项目', 14, False, RGBColor(0x8F, 0xA3, 0xB8))])

# ---------------------------------------------------------------- 概览
s = new_slide(prs)
header(s, '产品概览', '一个面向校园日常的论坛，使用者与管理者双角色，覆盖发帖到内容治理的完整闭环')
cards = [
    ('9 个版块', '课程 / 生活 / 问答 / 失物 / 二手 / 社团 / 公告 / 科技 / 文学'),
    ('2 类角色', '普通使用者 + 管理者工作台，权限边界明确标注'),
    ('18 条场景', '七类基础场景 + 特色内容形态，覆盖真实校园需求'),
    ('3 浏览器', 'Chromium / Edge / Firefox 各 69/69；Node 69/69；仓储 7/7；组合 76/76'),
]
for i, (k, v) in enumerate(cards):
    x = 0.55 + i * 3.12
    add_rect(s, x, 1.4, 2.95, 2.0, FAINT, LINE)
    add_text(s, x + 0.2, 1.6, 2.55, 0.5, [(k, 20, True, BLUE)])
    add_text(s, x + 0.2, 2.25, 2.55, 1.0, [(v, 13, False, MUTE)])
add_text(s, 0.55, 3.65, 4.0, 0.35, [('产品定位', 18, True, INK)])
add_text(s, 0.55, 4.12, 5.45, 1.15, [('轻发布、重讨论、有秩序：重点防刷评、灌水与举报轰炸；匿名按账号与日期稳定编号，积分用于校园互助。', 14, False, MUTE)])
add_rect(s, 6.35, 3.65, 6.4, 2.25, FAINT, LINE)
add_text(s, 6.6, 3.85, 5.9, 0.3, [('权限边界', 17, True, NAVY)])
for i, (role, can, cannot) in enumerate([
    ('普通使用者', '浏览、搜索、发帖、回复、收藏、投票、举报', '不能处理举报、隐藏内容或限制账号'),
    ('管理者工作台', '处理举报、隐藏 / 恢复、限制 / 恢复账号、查看审计', '不改变普通使用者的匿名展示规则'),
]):
    y = 4.3 + i * 0.65
    add_text(s, 6.6, y, 1.4, 0.25, [(role, 12.5, True, BLUE if i == 0 else RED)])
    add_text(s, 8.1, y, 4.25, 0.25, [('可：' + can + '；不可：' + cannot, 11.5, False, INK)])

# ---------------------------------------------------------------- 功能权限工程图
s = new_slide(prs)
header(s, '功能与权限工程图', '角色、入口、共享规则和治理动作的责任边界')
add_svg(s, ROOT / 'Review3' / 'diagrams' / 'fig-01-permission.svg', 0.45, 1.5, 12.4, 5.75)

# ---------------------------------------------------------------- 账号登录与 RBAC 工程图
s = new_slide(prs)
header(s, '账号登录、会话与 RBAC', '密码哈希、会话 Cookie、失败锁定、角色授权、申诉和审计已由本地服务端原型实现')
add_svg(s, ROOT / 'Review3' / 'diagrams' / 'fig-06-auth-session.svg', 0.45, 1.5, 12.4, 5.75)

# ---------------------------------------------------------------- 服务端权限矩阵
s = new_slide(prs)
header(s, '服务端权限矩阵', '服务端从会话和角色读取权限，前端入口不能替代授权判断')
cols = [('角色', 0.55, 1.65), ('允许的操作', 2.35, 6.2), ('禁止与审计边界', 8.75, 4.0)]
for title, x, w in cols:
    add_rect(s, x, 1.35, w, 0.55, NAVY, None)
    add_text(s, x + 0.12, 1.49, w - 0.24, 0.25, [(title, 13, True, WHITE)], align=PP_ALIGN.CENTER)
matrix = [
    ('student', '浏览、搜索、发帖、回复、编辑本人内容、收藏、投票、赞踩、举报、私信、屏蔽、申诉、导出和注销本人数据', '不能处理举报、隐藏内容、限制账号或查看管理审计'),
    ('moderator', '继承 student；查看举报队列，处理帖子 / 回复 / 私信举报，隐藏 / 恢复内容，限制 / 恢复账号，审核申诉，查看近期审计', '不能导出完整审计，不能修改角色来源，不能读取密码或令牌'),
    ('admin', '继承 moderator；导出完整审计，执行管理员初始化和环境配置', '不能读取密码明文，所有角色变更和导出都写入审计'),
]
for i, row in enumerate(matrix):
    y = 1.92 + i * 1.45
    fill = FAINT if i % 2 == 0 else WHITE
    for (txt, x, w) in zip(row, [0.55, 2.35, 8.75], [1.65, 6.2, 4.0]):
        add_rect(s, x, y, w, 1.28, fill, LINE)
        add_text(s, x + 0.14, y + 0.14, w - 0.28, 0.98, [(txt, 11.5 if x != 0.55 else 13, x == 0.55, BLUE if x == 0.55 else INK)], anchor=MSO_ANCHOR.MIDDLE)
add_rect(s, 0.55, 6.35, 12.2, 0.55, RGBColor(0xE9, 0xF5, 0xEE), LINE)
add_text(s, 0.8, 6.5, 11.7, 0.25, [('角色来源：已验证校园身份 groups 映射 bbs-admin → admin、bbs-moderator → moderator，其余有效身份 → student；请求体中的 role / actorId 不参与授权。', 11.5, False, INK)])

# ---------------------------------------------------------------- API 协议
s = new_slide(prs)
header(s, '服务端 API 协议总览', '认证、内容、治理和账户隐私接口使用统一 JSON 错误协议')
api_rows = [
    ('认证', 'POST /api/auth/register · POST /api/auth/login · POST /api/auth/logout · GET /api/auth/me · POST /api/auth/password-reset/* · POST /api/auth/password', '校园身份注册、账号密码登录、会话、找回、改密和旧会话撤销'),
    ('内容', 'GET/POST /api/content/posts · POST /api/content/posts/:id/replies', '可见帖子查询、发帖、回复；服务端读取会话作者并校验账号状态'),
    ('治理', 'POST /api/content/posts/:id/reports · POST /api/content/posts/:postId/replies/:replyId/reports · GET/POST /api/admin/reports/:id', '举报去重、高风险升级、驳回、隐藏、恢复和处理回执'),
    ('账号治理', 'POST /api/admin/accounts/:id/status · POST/GET /api/account/appeals · POST /api/admin/appeals/:id', '限制 / 恢复账号、提交申诉和管理者审核'),
    ('审计隐私', 'GET /api/admin/audit · GET /api/admin/audit/export · GET/DELETE /api/account · GET/POST /api/account/sessions', '近期审计、完整导出、个人数据导出 / 注销和会话管理'),
    ('社交', 'POST/GET /api/account/messages/:id · GET/POST /api/account/notifications · POST /api/account/blocks/:id · POST /api/account/messages/:id/reports', '私信、通知已读、屏蔽和私信举报'),
]
y = 1.35
for i, (group, path, desc) in enumerate(api_rows):
    fill = FAINT if i % 2 == 0 else WHITE
    add_rect(s, 0.55, y, 1.55, 0.82, NAVY if i < 2 else BLUE, None)
    add_text(s, 0.65, y + 0.12, 1.35, 0.55, [(group, 12, True, WHITE)], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
    add_rect(s, 2.2, y, 5.75, 0.82, fill, LINE)
    add_text(s, 2.38, y + 0.12, 5.4, 0.55, [(path, 10.3, True, INK)], anchor=MSO_ANCHOR.MIDDLE)
    add_rect(s, 8.05, y, 4.7, 0.82, fill, LINE)
    add_text(s, 8.25, y + 0.12, 4.3, 0.55, [(desc, 10.5, False, INK)], anchor=MSO_ANCHOR.MIDDLE)
    y += 0.9
add_text(s, 0.55, 6.88, 12.2, 0.3, [('变更请求要求同源 Origin + HttpOnly bbs_session；错误统一为 { error }，使用 400 / 401 / 403 / 404 / 409 / 429 表达参数、认证、权限、资源、重复和限流结果。', 11.5, False, MUTE)])

# ---------------------------------------------------------------- 管理初始化与审计
s = new_slide(prs)
header(s, '管理员初始化与审计留存', '管理员角色来源、初始化顺序和审计字段形成可追踪的治理协议')
add_svg(s, ROOT / 'Review3' / 'diagrams' / 'fig-05-test-evidence.svg', 0.45, 1.45, 6.3, 5.35)
add_rect(s, 7.05, 1.45, 5.7, 5.35, FAINT, LINE)
add_text(s, 7.35, 1.75, 5.1, 0.35, [('初始化顺序', 18, True, NAVY)])
bullets(s, 7.35, 2.25, 4.95, 2.15, [
    '执行 schema、迁移和虚构种子，创建角色与校园身份目录。',
    '绑定已验证校园身份组，使用管理员账号登录并检查 /api/auth/me。',
    '执行一次近期审计查询和完整审计导出，确认导出动作自身已记录。',
], 12)
add_text(s, 7.35, 4.65, 5.1, 0.35, [('审计字段与留存', 18, True, NAVY)])
bullets(s, 7.35, 5.1, 4.95, 1.35, [
    '字段：actorId、action、targetType、targetId、result、reason、createdAt、requestId。',
    '治理失败回滚；管理员按部署要求设置归档周期、访问范围、备份位置和告警接收人。',
], 12)

# ---------------------------------------------------------------- 系统架构
def layer(y, title, desc, fill, text=WHITE):
    add_rect(s, 0.9, y, 11.5, 0.98, fill)
    add_text(s, 1.15, y + 0.08, 3.0, 0.82, [(title, 17, True, text)])
    add_text(s, 4.25, y + 0.08, 8.0, 0.82, [(desc, 12.5, False, text)])


s = new_slide(prs)
header(s, '系统架构', '表现层 · 规则层 · 存储层 · 测试层 · 交付边界')
layer(1.35, '表现层', '单页 HTML：信息流 / 详情 / 发帖·回复 / 管理台 / 积分', NAVY)
layer(2.48, '规则层', 'culture.js + 内联逻辑：投票·赞踩 · 积分账本 · 匿名编号 · 限流防刷', BLUE)
layer(3.61, '存储层', 'localStorage + 结构校验 + 双写回滚：帖子/回复/收藏/举报/积分流水', RGBColor(0x2B, 0x6F, 0x6F))
layer(4.74, '测试层', '可复跑：Node、可访问性与服务端 69 · 仓储 7 · 组合 76 · 三浏览器各 69/69', RGBColor(0x8A, 0x6D, 0x3B))
layer(5.87, '交付边界', '单页演示继续使用 localStorage；server=1 进入密码登录、会话、RBAC、限制恢复和 JSON 持久化服务模式', RGBColor(0x7A, 0x3E, 0x6E))
for y in (2.33, 3.46, 4.59, 5.72):
    add_text(s, 6.35, y, 0.6, 0.3, [('▼', 14, True, MUTE)], align=PP_ALIGN.CENTER)
add_text(s, 0.9, 7.0, 11.5, 0.4,
         [('本页把单页原型、服务端账号模式、规则模块、持久化边界和测试证据放在同一张图中，分别说明运行方式。', 12, False, MUTE)])

# ---------------------------------------------------------------- 功能地图
s = new_slide(prs)
header(s, '功能地图与组织架构', '所有能力按使用者 / 管理者两类身份组织，数据层与规则层分离')
add_rect(s, 0.55, 1.4, 6.0, 5.0, FAINT, LINE)
add_text(s, 0.75, 1.55, 5.6, 0.4, [('使用者端', 18, True, BLUE)])
bullets(s, 0.75, 2.1, 5.6, 4.2, [
    ('浏览 9 个版块；关键词搜索覆盖标题、正文和回复；支持最新 / 最热、分页、收藏筛选和十大讨论榜。', 12.5, False),
    ('发帖支持分类、匿名、草稿恢复、投票；提交前校验空输入、长度和重复请求。', 12.5, False),
    ('回复支持主楼、楼中楼、引用和本人编辑；帖子与回复都显示本地化时间。', 12.5, False),
    ('点赞点踩互斥且可取消；投票一账号一票可改选；积分流水记录获得、赠送和公益目标。', 12.5, False),
    ('物品收出、校园教程、观影 / 观赛评论楼使用不同内容字段和状态。', 12.5, False),
])
add_rect(s, 6.85, 1.4, 6.0, 5.0, FAINT, LINE)
add_text(s, 7.05, 1.55, 5.6, 0.4, [('管理者端', 18, True, NAVY)])
bullets(s, 7.05, 2.1, 5.6, 4.2, [
    ('举报支持帖子 / 回复独立提交、重复举报阻止、待处理保留、版主驳回、隐藏和恢复；开盒、人肉和紧急安全进入高风险升级。', 12.5, False),
    ('内容管理、分类目录、计数和举报列表共享状态，恢复后前台同步。', 12.5, False),
    ('账号限制后仍可阅读，但禁止发帖、回复、举报和互动；支持服务端限流、个人数据导出和主动注销。', 12.5, False),
    ('双写失败回滚；审计记录包含操作者、动作、目标、结果、时间和请求标识。', 12.5, False),
    ('本机账号切换属于 localStorage 演示；服务端模式从会话读取身份，前端账号下拉框不能改变服务端角色。', 12, False),
])
add_text(s, 0.55, 6.55, 12.2, 0.5, [('组织架构：单页 HTML 原型 + 规则模块（投票/评价/积分）+ 可复跑测试脚本 + 数据库草案（PostgreSQL）', 13, False, MUTE)])

# ---------------------------------------------------------------- 信息流
s = new_slide(prs)
header(s, '信息流与检索', '9 版块、全文搜索、收藏筛选、按领域分区的十大讨论榜')
add_image_fit(s, SHOTS / 'final-nine-boards-focus.png', 0.55, 1.2, 6.1, 3.25)
add_text(s, 0.55, 4.53, 6.1, 0.35, [('9 版块信息流与侧栏入口', 13, False, MUTE)])
add_image_fit(s, SHOTS / 'final-search.png', 6.85, 1.2, 5.9, 3.25)
add_text(s, 6.85, 4.53, 5.9, 0.35, [('关键词搜索：中文组词保护、焦点保留', 13, False, MUTE)])
add_text(s, 0.55, 4.95, 12.2, 0.65, [('操作闭环：切换版块 → 输入关键词 → 选择最新 / 最热 → 分页加载 → 收藏筛选；空列表、刷新冷却和中文输入法组词完成后的延迟更新均有处理。', 13, False, INK)])

# ---------------------------------------------------------------- 搜索原理工程图
s = new_slide(prs)
header(s, '搜索原理与算法', '输入法事件、查询预处理、过滤排序、分页和结果渲染分阶段完成')
add_svg(s, ROOT / 'Review3' / 'diagrams' / 'fig-02-search-pipeline.svg', 0.45, 1.5, 12.4, 5.75)

# ---------------------------------------------------------------- 十大讨论榜
s = new_slide(prs)
header(s, '十大讨论榜', '独立页面展示榜单结构、领域配额和排序规则')
add_image_fit(s, SHOTS / 'final-top-ten-upper.png', 0.65, 1.25, 7.5, 4.95)
add_rect(s, 8.45, 1.25, 4.25, 5.45, FAINT, LINE)
add_text(s, 8.75, 1.55, 3.7, 0.35, [('榜单生成规则', 18, True, NAVY)])
bullets(s, 8.75, 2.1, 3.55, 3.8, [
    ('先取最近 7×24 小时内的有效帖子，排除已删除和不可见内容。', 13, False),
    ('按科技与学术、校园生活、文学与社群三类分桶，目标配额为 3 / 4 / 3。', 13, False),
    ('每个候选桶先统计有效回复数，再按回复数 DESC、发布时间 DESC、帖子 ID DESC 排序。', 13, False),
    ('分桶取满后合并为 10 条；某个领域候选不足时保留实际候选，不制造空数据。', 13, False),
    ('赞踩、投票和积分不参与榜单排序；每次查询重新计算，避免旧缓存污染结果。', 13, False),
])

# ---------------------------------------------------------------- 榜单算法工程图
s = new_slide(prs)
header(s, '十大讨论榜生成算法', '候选集、领域配额、有效回复计数和稳定排序键')
add_svg(s, ROOT / 'Review3' / 'diagrams' / 'fig-03-ranking-algorithm.svg', 0.45, 1.5, 12.4, 5.75)

# ---------------------------------------------------------------- 内容创作
s = new_slide(prs)
header(s, '内容创作与交流', '发帖、回复、楼内引用、编辑、草稿恢复')
add_image_fit(s, SHOTS / 'draft-restored.png', 0.55, 1.35, 6.0, 3.0)
add_text(s, 0.55, 4.4, 6.0, 0.4, [('发帖表单：分类 · 匿名 · 草稿保留', 13, False, MUTE)], anchor=MSO_ANCHOR.MIDDLE)
add_image_fit(s, SHOTS / 'final-anonymous-quote.png', 6.85, 1.35, 5.9, 3.0)
add_text(s, 6.85, 4.4, 5.9, 0.4, [('楼内引用回复 + 匿名编号展示', 13, False, MUTE)], anchor=MSO_ANCHOR.MIDDLE)
add_rect(s, 0.55, 5.0, 12.2, 1.9, FAINT, LINE)
bullets(s, 0.75, 5.15, 11.9, 1.7, [
    ('主楼与评论支持本人编辑；编辑与发布共用同一套校验与保存失败回滚。', 14, False),
    ('草稿在页面内往返保留、提交后清空；中文输入法组词完成后才触发搜索。', 14, False),
    ('回复支持楼层引用，匿名身份按账号与日期稳定映射；帖子和回复同时展示本地化时间与 machine-readable 的 <time datetime>。', 13, False),
])

# ---------------------------------------------------------------- 校园文化建设
s = new_slide(prs)
header(s, '校园文化建设', '投票、点赞点踩、积分、公益目标')
add_image_fit(s, SHOTS / 'final-poll-reaction.png', 0.55, 1.35, 6.0, 2.9)
add_text(s, 0.55, 4.3, 6.0, 0.4, [('投票（一账号一票，可改选）与赞踩', 13, False, MUTE)], anchor=MSO_ANCHOR.MIDDLE)
add_image_fit(s, SHOTS / 'final-points-goal.png', 6.85, 1.35, 5.9, 2.9)
add_text(s, 6.85, 4.3, 5.9, 0.4, [('积分收支与公益目标支持', 13, False, MUTE)], anchor=MSO_ANCHOR.MIDDLE)
add_rect(s, 0.55, 4.9, 12.2, 2.2, FAINT, LINE)
bullets(s, 0.75, 5.05, 11.9, 2.0, [
    ('积分获得：发帖 +2、回复 +1、教程被认可、失物互助完成；使用：赠送给他人 / 支持公益目标。', 14, False),
    ('赠送积分仅在"非匿名、其他账号"的帖子出现，避免通过收款人反推匿名作者；每天赠送次数受限。', 14, False),
    ('投票遵守一账号一票并支持改选；赞与踩互斥，第二次点击可取消；所有积分变化写入可追溯流水。', 13, False),
])

# ---------------------------------------------------------------- 特色内容形态
s = new_slide(prs)
header(s, '特色内容形态', '物品收出、校园教程、实时观影 / 观赛评论楼')
rows = [
    ('final-item.png', '物品收出：求购、转让、寻物、招领统一使用状态字段，支持列表筛选与状态变更。'),
    ('final-tutorial.png', '校园教程：教程内容可被认可并产生积分贡献，避免把普通互动和贡献奖励混为一谈。'),
    ('final-live.png', '观影 / 观赛评论楼：本地演示支持跨标签刷新，真实系统需要服务端实时通道与并发控制。'),
]
for i, (img, cap) in enumerate(rows):
    x = 0.55 + i * 4.15
    add_image_fit(s, SHOTS / img, x, 1.4, 3.95, 3.4)
    add_text(s, x, 4.9, 3.95, 1.2, [(cap, 13, False, MUTE)])

# ---------------------------------------------------------------- 账号与治理
s = new_slide(prs)
header(s, '账号与内容治理', '演示账号切换、禁言/恢复、举报处理、分类目录')
add_image_fit(s, SHOTS / 'final-account-controls-focus.png', 0.55, 1.35, 6.0, 3.0)
add_text(s, 0.55, 4.4, 6.0, 0.4, [('账号管理：禁言 / 恢复 + 审计', 13, False, MUTE)], anchor=MSO_ANCHOR.MIDDLE)
add_image_fit(s, SHOTS / 'moderator-reports.png', 6.85, 1.35, 5.9, 3.0)
add_text(s, 6.85, 4.4, 5.9, 0.4, [('管理者举报处理工作台', 13, False, MUTE)], anchor=MSO_ANCHOR.MIDDLE)
add_rect(s, 0.55, 5.0, 12.2, 1.9, FAINT, LINE)
bullets(s, 0.75, 5.15, 11.9, 1.7, [
    ('无参数打开页面是本机 localStorage 演示；使用 ?server=1 后进入密码登录、会话、RBAC、账号限制 / 恢复、会话撤销和服务端审计流程。', 14, False),
    ('隐藏/恢复与举报状态双向同步；第二次写入失败会回滚并核对两份存储值。', 14, False),
    ('账号禁言后仍可阅读，但不能发帖、回复、举报或互动；恢复后保留治理历史，方便演示“治理—恢复”闭环。', 13, False),
    ('审计记录包含操作者、动作、目标、结果、时间和请求标识，支持全部 / 成功 / 失败 / 待确认筛选及 JSON 导出。', 13, False),
])

# ---------------------------------------------------------------- 治理状态工程图
s = new_slide(prs)
header(s, '内容治理状态图', '举报、内容状态和账号限制分别保存，并通过审计记录建立可追溯关系')
add_svg(s, ROOT / 'Review3' / 'diagrams' / 'fig-04-governance-state.svg', 0.45, 1.5, 12.4, 5.75)

# ---------------------------------------------------------------- 健壮性与隐私
s = new_slide(prs)
header(s, '健壮性与隐私设计', '四类风险分别处理：刷屏、数据异常、隐私暴露和生产安全')
cards = [
    ('防滥用', BLUE, '服务端按账号对发帖、回复和举报限频并返回 Retry-After；重复对象在写入前拦截，页面显示冷却时间。'),
    ('异常恢复', RGBColor(0x4B, 0x7F, 0x52), '空输入、超长输入、空列表、超大数据、localStorage 读写失败和治理双写失败都有错误、回退或回滚路径。'),
    ('隐私边界', NAVY, '匿名编号按账号与日期稳定生成；页面提示不要填写联系方式、证件、精确住址和交易敏感信息。'),
    ('生产安全', RED, '高风险举报升级、回复治理、账号导出 / 注销已接入原型服务；生产环境仍需证据保全、值班响应和数据库事务。'),
]
for i, (title, color, desc) in enumerate(cards):
    x = 0.65 + (i % 2) * 6.15
    y = 1.45 + (i // 2) * 2.45
    add_rect(s, x, y, 5.75, 2.05, FAINT if i % 2 == 0 else WHITE, LINE)
    add_rect(s, x, y, 5.75, 0.58, color, color)
    add_text(s, x + 0.22, y + 0.16, 5.3, 0.25, [(title, 16, True, WHITE)], align=PP_ALIGN.CENTER)
    add_text(s, x + 0.32, y + 0.82, 5.1, 0.95, [(desc, 12.5, False, INK)], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
add_text(s, 0.65, 6.55, 12.0, 0.35, [('设计原则：用户看到明确反馈，管理员看到可追溯状态，生产环境再接入服务端风控和人工响应。', 13, True, INK)], align=PP_ALIGN.CENTER)

# ---------------------------------------------------------------- 测试体系
s = new_slide(prs)
header(s, '测试方法与结果', '测试方法、工具链、执行范围和结果均有原始证据')
chart_data = CategoryChartData()
chart_data.categories = ['数据层', 'Chromium', 'Edge', 'Firefox']
chart_data.add_series('通过用例', (35, 68, 68, 68))
add_text(s, 0.7, 1.25, 12.0, 0.3, [('方法：单元 / 规则测试 → 可访问性结构检查 → Playwright 端到端回归 → 连续操作与失败注入复核。', 14, False, INK)])
flow = [
    ('1 Node.js test', '规则、存储、失败回退'),
    ('2 Playwright', '可访问性、焦点、键盘路径'),
    ('3 三浏览器', 'Chromium / Edge / Firefox'),
    ('4 失败注入', '连续操作、限频、回滚、审计'),
]
for i, (title, desc) in enumerate(flow):
    x = 0.7 + i * 3.05
    add_rect(s, x, 1.7, 2.55, 1.0, FAINT, LINE)
    add_text(s, x + 0.15, 1.86, 2.25, 0.25, [(title, 14, True, NAVY)])
    add_text(s, x + 0.15, 2.2, 2.25, 0.35, [(desc, 11.5, False, MUTE)])
    if i < len(flow) - 1:
        add_text(s, x + 2.62, 1.98, 0.35, 0.3, [('→', 22, True, BLUE)], align=PP_ALIGN.CENTER)
chart = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.7), Inches(3.15), Inches(5.6), Inches(3.25), chart_data).chart
chart.has_legend = False
plot = chart.plots[0]
plot.has_data_labels = True
plot.gap_width = 120
series = plot.series[0]
series.format.fill.solid()
series.format.fill.fore_color.rgb = BLUE
add_text(s, 0.7, 6.55, 5.6, 0.35, [('Node、可访问性与服务端 69/69；仓储 7/7；组合 76/76；Chromium 69/69', 13, False, MUTE)])
add_rect(s, 6.6, 3.15, 6.2, 3.25, FAINT, LINE)
add_text(s, 6.8, 3.35, 5.9, 0.4, [('实际覆盖与结果', 16, True, INK)])
bullets(s, 6.8, 3.85, 5.8, 2.35, [
    ('测试过程：Node 规则与存储测试 → 可访问性结构测试 → Playwright 三浏览器回归 → 连续操作稳定性检查。', 13, False),
    ('当前结果：Node、可访问性与服务端 69/69；仓储 7/7；组合 76/76；Chromium、Edge、Firefox 各 69/69。', 14, False),
    ('回归覆盖正常路径、空态、重复请求、读写失败、回滚、390px 窄屏、键盘 Escape、账号治理和审计导出。', 13, False),
    ('另有旧版 600.6 秒 / 791 轮连续操作记录，单独标注为历史版本数据。', 13, False),
])

# ---------------------------------------------------------------- 质量门禁
s = new_slide(prs)
header(s, '代码质量门禁', '本地质量工具可复跑，Cloud 门禁单独记录配置状态')
cd = CategoryChartData()
cd.categories = ['Bugs', '漏洞', '代码异味', '重复率%']
cd.add_series('首扫', (0, 2, 0, 0))
cd.add_series('修复后', (0, 0, 0, 0))
ch = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.7), Inches(1.6), Inches(5.6), Inches(4.4), cd).chart
ch.has_legend = True
ch.legend.position = XL_LEGEND_POSITION.BOTTOM
ch.legend.include_in_layout = False
add_text(s, 0.7, 6.2, 5.6, 0.4, [('Semgrep 168 条规则 / 0 findings；CodeQL 201 条规则 / 0 findings', 12.5, False, MUTE)])
add_rect(s, 6.6, 1.6, 6.2, 4.4, FAINT, LINE)
add_text(s, 6.8, 1.75, 5.9, 0.4, [('质量门禁', 16, True, INK)])
bullets(s, 6.8, 2.25, 5.8, 3.6, [
    ('Semgrep OSS：以 JavaScript 安全规则扫描 132 个 Git 跟踪文件，加载 168 条规则，结果为 0 findings。', 12.5, False),
    ('ESLint：对 culture.js 执行规则检查，0 errors、0 warnings；结果写入 eslint-culture.json。', 12.5, False),
    ('CodeQL：扫描 7 个 JS/TS 文件与 2 个 Actions 文件，加载 201 条规则，0 findings，SARIF 已归档。', 12.5, False),
    ('SonarQube Community 保留历史扫描证据；Cloud 需要项目键、组织名、令牌和管理员侧门禁配置。', 12.5, False),
    ('质量工具解决不同问题：规则缺陷、代码风格、数据流安全和质量门禁不能混写成一个数字。', 12.5, False),
])

# ---------------------------------------------------------------- 测试证据工程图
s = new_slide(prs)
header(s, '测试证据链工程图', '工具、方法、结果和归档文件之间的对应关系')
add_svg(s, ROOT / 'Review3' / 'diagrams' / 'fig-05-test-evidence.svg', 0.45, 1.5, 12.4, 5.75)

# ---------------------------------------------------------------- 工程优势
s = new_slide(prs)
header(s, '工程优势', '相比一般课程原型，我们多做到了什么')
rows = [
    ('证据可复现', '测试脚本、原始 JSON / SARIF、截图和 GIF 全部入库', 'Node、Playwright、三浏览器和质量工具都有固定入口与结果文件'),
    ('失败可恢复', '读取坏数据不会直接让页面崩溃', '默认数据回退、旧状态保护、双写失败回滚和失败审计同时存在'),
    ('质量有门禁', '不把“功能跑通”当成代码质量', 'Semgrep、ESLint、CodeQL 分工检查；SonarQube 历史结果单独标明来源'),
    ('交互有边界', '不只演示正常路径', '空态、限频、重复请求、焦点、Escape、390px、账号限制和恢复均有验证'),
    ('交付可审计', '需求、实现和证据互相对应', 'Lab 15 项、功能场景、缺陷记录、测试结果和最终 PPT 形成索引'),
]
y = 1.4
for k, a, b in rows:
    add_rect(s, 0.55, y, 2.6, 1.0, FAINT, LINE)
    add_text(s, 0.7, y + 0.15, 2.35, 0.7, [(k, 15, True, NAVY)], anchor=MSO_ANCHOR.MIDDLE)
    add_rect(s, 3.15, y, 4.5, 1.0, WHITE, LINE)
    add_text(s, 3.3, y + 0.12, 4.25, 0.76, [(a, 11.5, False, MUTE)], anchor=MSO_ANCHOR.MIDDLE)
    add_rect(s, 7.65, y, 5.15, 1.0, WHITE, LINE)
    add_text(s, 7.8, y + 0.12, 4.9, 0.76, [(b, 11.5, False, INK)], anchor=MSO_ANCHOR.MIDDLE)
    y += 1.12

# ---------------------------------------------------------------- 分层架构
s = new_slide(prs)
header(s, '系统分层与数据边界', '界面、业务规则、持久化和测试证据各自负责什么')
layers = [
    ('界面层', '单页 HTML / CSS / JS\n搜索、详情、发帖、管理台、演示控制台', BLUE),
    ('业务规则层', '搜索与分页 · 投票与赞踩 · 积分流水\n举报治理 · 账号限制 · 审计筛选', NAVY),
    ('持久化层', 'localStorage 原型数据\n版本化快照 · 读写失败回退 · 双写回滚', RGBColor(0x4B, 0x7F, 0x52)),
    ('验证与交付层', 'Node 测试 · Playwright 三浏览器\n截图 / GIF · JSON / SARIF · Lab 对照', RED),
]
for i, (title, desc, color) in enumerate(layers):
    y = 1.45 + i * 1.3
    add_rect(s, 0.8, y, 2.3, 0.9, color, color)
    add_text(s, 1.0, y + 0.25, 1.9, 0.35, [(title, 17, True, WHITE)], align=PP_ALIGN.CENTER)
    add_rect(s, 3.35, y, 8.9, 0.9, FAINT if i % 2 == 0 else WHITE, LINE)
    add_text(s, 3.65, y + 0.17, 8.3, 0.55, [(desc, 14, False, INK)])
    if i < len(layers) - 1:
        add_text(s, 1.72, y + 0.92, 0.4, 0.28, [('↓', 20, True, MUTE)], align=PP_ALIGN.CENTER)
add_text(s, 0.8, 6.8, 11.8, 0.35, [('边界说明：当前交付把“浏览器内可运行的原型”和“可复跑的工程证据”完整交付；localStorage、角色切换和管理入口均在界面中明确标注。', 13, False, MUTE)])

# ---------------------------------------------------------------- 普通使用者业务闭环
s = new_slide(prs)
header(s, '普通使用者业务闭环', '四个阶段一一对应：发现内容、阅读确认、互动记录、第二账号复核')
steps = [
    ('01 发现', '搜索关键词', '输入关键词，切换版块、排序和分页', '结果更新、焦点保留、空结果显示空态'),
    ('02 阅读', '打开帖子', '查看正文、匿名号、时间、回复和楼中楼', '详情页读取当前账号的收藏和互动状态'),
    ('03 互动', '完成互动', '收藏、回复、楼中楼、投票、赞踩', '输入校验、重复请求限制、积分流水写入'),
    ('04 复核', '切换账号', '第二个学生查看同一个帖子', '匿名身份、收藏、投票和回复状态按账号隔离'),
]
for i, (stage, title, action, result) in enumerate(steps):
    x = 0.55 + i * 3.16
    add_rect(s, x, 1.45, 2.9, 4.95, FAINT if i % 2 == 0 else WHITE, LINE)
    add_rect(s, x, 1.45, 2.9, 0.72, [BLUE, NAVY, RGBColor(0x4B, 0x7F, 0x52), RED][i])
    add_text(s, x + 0.18, 1.66, 2.54, 0.28, [(stage, 16, True, WHITE)], align=PP_ALIGN.CENTER)
    add_text(s, x + 0.2, 2.45, 2.5, 0.5, [(title, 16, True, NAVY)], align=PP_ALIGN.CENTER)
    add_text(s, x + 0.22, 3.25, 2.46, 1.1, [(action, 13, False, INK)], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
    add_rect(s, x + 0.2, 4.75, 2.5, 1.15, RGBColor(0xEF, 0xF4, 0xFA), LINE)
    add_text(s, x + 0.35, 4.92, 2.2, 0.8, [(result, 11.5, False, MUTE)], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
    if i < 3:
        add_text(s, x + 2.92, 3.35, 0.25, 0.35, [('→', 20, True, MUTE)], align=PP_ALIGN.CENTER)
add_text(s, 0.55, 6.7, 12.0, 0.35, [('闭环结果：发现 → 阅读 → 互动 → 积分流水 → 换账号复核；四个阶段、四个结果框，数量完全对应。', 13, True, INK)], align=PP_ALIGN.CENTER)

# ---------------------------------------------------------------- 治理泳道
s = new_slide(prs)
header(s, '举报与账号治理泳道', '举报状态、内容状态和账号限制在同一条治理链上保持一致')
for i, (name, color) in enumerate([('使用者', BLUE), ('系统', NAVY), ('版主', RED), ('审计记录', RGBColor(0x4B, 0x7F, 0x52))]):
    y = 1.25 + i * 1.35
    add_rect(s, 0.5, y, 1.55, 0.85, color, color)
    add_text(s, 0.65, y + 0.25, 1.25, 0.3, [(name, 14, True, WHITE)], align=PP_ALIGN.CENTER)
    add_rect(s, 2.2, y, 10.6, 0.85, FAINT if i % 2 == 0 else WHITE, LINE)
for y, title, desc in [
    (1.25, '提交举报', '提交原因 → 校验空输入 / 重复请求 → 进入待处理'),
    (2.6, '状态关联', '举报对象、内容隐藏状态、账号限制状态分别保存并可互相核对'),
    (3.95, '版主处置', '驳回 / 隐藏 / 恢复内容；限制账号 / 恢复账号'),
    (5.3, '结果留痕', '操作者、动作、目标、结果、时间、请求标识写入审计记录'),
]:
    add_text(s, 2.5, y + 0.18, 2.25, 0.3, [(title, 14, True, NAVY)])
    add_text(s, 4.9, y + 0.18, 7.35, 0.35, [(desc, 13, False, INK)])
add_text(s, 0.55, 6.85, 12.0, 0.3, [('恢复路径：恢复内容后，内容管理、举报列表和前台详情同时显示恢复状态；账号恢复后治理历史仍保留。', 13, False, MUTE)])

# ---------------------------------------------------------------- 异常恢复
s = new_slide(prs)
header(s, '异常处理与恢复路径', '异常不是弹窗终点，而是可回到稳定状态的业务流程')
err = [
    ('输入异常', '空输入 / 超长输入', '阻止提交 → 显示原因 → 保留焦点 → 用户修正'),
    ('重复请求', '重复举报 / 重复投票 / 高频互动', '幂等校验 / 冷却计时 → 返回当前状态，不重复写入'),
    ('存储异常', '读取失败 / 写入失败 / 数据损坏', '回退默认数据 → 提示恢复 → 保留可继续操作的最小状态'),
    ('治理双写异常', '内容与举报状态不同步', '回滚已写入状态 → 生成失败审计 → 页面显示待确认'),
]
for i, (a, b, c) in enumerate(err):
    x = 0.6 + (i % 2) * 6.25
    y = 1.45 + (i // 2) * 2.2
    add_rect(s, x, y, 5.75, 1.65, FAINT, LINE)
    add_text(s, x + 0.22, y + 0.18, 5.2, 0.3, [(a, 16, True, NAVY)])
    add_text(s, x + 0.22, y + 0.58, 5.2, 0.32, [(b, 13, False, RED)])
    add_text(s, x + 0.22, y + 1.0, 5.2, 0.45, [(c, 13, False, INK)])
add_text(s, 0.65, 6.35, 12.0, 0.55, [('已验证边界：空列表、390px 窄屏、Escape 返回、localStorage 读写失败、恢复失败、重复请求和状态回滚均有对应测试或演示入口。', 14, True, INK)])

# ---------------------------------------------------------------- Lab 检查点闭环
s = new_slide(prs)
header(s, 'Lab 检查点闭环', '原型范围内 15 项均已落实证据；生产系统边界单独列出')
checkpoint_rows = [
    ('原型系统', '8 项', '功能 / 界面 / 安全 / 可靠性 / 质量 / 注释 / 帮助 / 其他', '已完成：功能、异常、治理和本地质量证据齐全'),
    ('系统测试', '7 项', '单元 / 功能 / 性能 / 稳定性 / 总结 / 缺陷 / 其他', '已完成：Node 69/69、仓储 7/7、组合 76/76、三浏览器 69/69、失败与稳定性证据归档'),
    ('过程交付', '附加要求', 'Git 历史 / Markdown / PPT / AI 说明 / 原始对话', '已完成：代码、文档、PPT、截图和质量原始结果已归档'),
]
y = 1.45
for left, count, scope, status in checkpoint_rows:
    add_rect(s, 0.65, y, 2.1, 1.25, FAINT, LINE)
    add_text(s, 0.85, y + 0.2, 1.7, 0.35, [(left, 16, True, NAVY)])
    add_text(s, 0.85, y + 0.62, 1.7, 0.3, [(count, 14, False, BLUE)])
    add_rect(s, 2.95, y, 5.0, 1.25, WHITE, LINE)
    add_text(s, 3.2, y + 0.22, 4.55, 0.8, [(scope, 13, False, INK)])
    add_rect(s, 8.15, y, 4.5, 1.25, WHITE, LINE)
    add_text(s, 8.4, y + 0.22, 4.05, 0.8, [(status, 13, False, MUTE)])
    y += 1.45
add_text(s, 0.65, 6.2, 12.0, 0.55, [('结论：Lab 评分表对应的原型、测试、文档、截图、GIF 和最终演示稿均已完成并归档。', 14, True, RED)])

# ---------------------------------------------------------------- GIF 播放
s = new_slide(prs)
header(s, 'GIF 播放演示', '进入 PowerPoint 幻灯片放映模式后播放；静态关键帧页作为兼容证据保留')
add_image_fit(s, SHOTS / 'campus-bbs-demo.gif', 0.7, 1.25, 8.2, 5.7)
add_rect(s, 9.25, 1.25, 3.45, 5.7, FAINT, LINE)
add_text(s, 9.55, 1.65, 2.85, 0.4, [('播放说明', 19, True, NAVY)])
bullets(s, 9.55, 2.3, 2.75, 3.8, [
    ('打开“幻灯片放映”而不是普通编辑预览。', 13, False),
    ('GIF 原文件为真实浏览器操作录制，包含光标标记。', 13, False),
    ('如果阅读器不执行动画，后面 8 页逐页展示同一 GIF 的真实关键帧。', 13, False),
    ('播放文件：screenshots/campus-bbs-demo.gif。', 13, False),
])

# ---------------------------------------------------------------- 演示：账号、治理与异常补充
extra_demo = [
    ('账号治理', 'final-account-controls-focus.png', '版主填写原因后限制账号；账号仍可阅读，但发帖、回复、举报和互动按钮全部受限。恢复后保留治理记录。服务端支持数据导出和主动注销。'),
    ('举报处理', 'moderator-reports.png', '举报列表保留待处理状态；帖子和回复都可治理，开盒、人肉和紧急安全进入高风险升级；版主可以驳回、隐藏或恢复内容。'),
    ('窄屏与键盘', 'ergonomics-mobile.png', '390px 窄屏保持主要操作可见；快捷菜单支持 Escape 收起并把焦点返回原按钮。'),
    ('草稿恢复', 'draft-restored.png', '发帖和回复草稿在页面内往返时保留，提交成功后清空；读取失败时回到可用的默认状态。'),
    ('积分与公益目标', 'final-points-goal.png', '积分流水记录发帖、回复、赠送和目标支持；余额校验、重复领取和账号限制均有规则保护。'),
]
for title, image, desc in extra_demo:
    s = new_slide(prs)
    header(s, f'现场演示补充 · {title}', '功能截图、操作结果和边界说明')
    add_image_fit(s, SHOTS / image, 0.65, 1.25, 7.8, 5.7)
    add_rect(s, 8.75, 1.25, 3.95, 5.7, FAINT, LINE)
    add_text(s, 9.05, 1.65, 3.25, 0.4, [(title, 19, True, NAVY)])
    add_text(s, 9.05, 2.35, 3.2, 1.7, [(desc, 14, False, INK)])
    add_text(s, 9.05, 4.55, 3.1, 0.8, [('截图来自当前原型的真实操作场景；账号、治理和异常边界不依赖文字假设。', 12.5, False, MUTE)])

# ---------------------------------------------------------------- 演示：一项功能一页
demo_titles = ['浏览信息流', '输入关键词', '打开十大讨论榜', '查看帖子详情', '收藏 / 赞踩', '回复互动', '切换第二账号', '举报治理处理']
demo_desc = [
    '从 9 个版块进入信息流，确认排序、分页和侧栏入口。',
    '输入中文关键词，验证组词期间不刷新，完成后高亮匹配结果。',
    '打开独立榜单页，查看领域配额、时间窗口和排序规则。',
    '进入帖子详情，查看时间、匿名编号、楼层回复和收藏状态。',
    '切换收藏与赞踩，验证同一账号重复操作的幂等和互斥。',
    '提交主楼回复，再进入楼中楼，观察校验、时间和积分流水。',
    '切换第二个学生账号，确认收藏、匿名身份和互动状态不串号。',
    '提交举报并进入治理台，完成驳回 / 隐藏 / 恢复的状态核对。',
]
for i in range(8):
    s = new_slide(prs)
    header(s, f'现场演示 {i + 1} · {demo_titles[i]}', '每个功能单独展示，截图来自同一份真实 GIF 录制')
    add_image_fit(s, SHOTS / f'demo-frame-{i+1:02d}.png', 0.7, 1.25, 8.0, 5.55)
    add_rect(s, 9.05, 1.25, 3.65, 5.55, FAINT, LINE)
    add_text(s, 9.35, 1.65, 3.05, 0.4, [(demo_titles[i], 19, True, NAVY)])
    add_text(s, 9.35, 2.35, 3.0, 1.2, [(demo_desc[i], 15, False, INK)])
    add_text(s, 9.35, 4.25, 3.0, 0.35, [('来源：campus-bbs-demo.gif', 12, False, MUTE)])
    add_text(s, 9.35, 4.75, 3.0, 0.8, [('PPT 保存关键帧，避免播放器不执行 GIF 动画时丢失演示证据。', 13, False, MUTE)])

# ---------------------------------------------------------------- 测试工具与详细交付
s = new_slide(prs)
header(s, '测试工具与固定命令', '每一类结果都能从仓库入口复跑，不把截图汇总表当作测试结果')
add_rect(s, 0.55, 1.3, 6.0, 5.55, FAINT, LINE)
add_text(s, 0.8, 1.55, 5.5, 0.35, [('本地测试入口', 18, True, NAVY)])
bullets(s, 0.8, 2.0, 5.45, 4.45, [
    ('node --test Review3/tests/storage.test.cjs Review3/tests/culture.test.cjs Review3/tests/accessibility.test.cjs Review3/tests/auth-service.test.cjs', 11.5, False),
    ('python Review3/tests/browser_regression.py -q', 12.5, False),
    ('$env:REVIEW3_BROWSER=edge 或 firefox，复跑其他浏览器', 12.5, False),
    ('python Review3/tests/stamp_media.py，给 PNG 加来源标记并检查媒体', 12.5, False),
    ('python Review3/generate_deck.py，按真实截图和结果生成 PPTX', 12.5, False),
])
add_rect(s, 6.85, 1.3, 5.95, 5.55, FAINT, LINE)
add_text(s, 7.1, 1.55, 5.4, 0.35, [('工具链', 18, True, NAVY)])
bullets(s, 7.1, 2.0, 5.35, 4.45, [
    ('Node.js 内置 test：规则、存储、认证和治理接口测试。', 12.5, False),
    ('Playwright 1.62.0：Chromium / Edge / Firefox 浏览器回归。', 12.5, False),
    ('Semgrep OSS、ESLint、CodeQL CLI：代码质量和安全扫描。', 12.5, False),
    ('GitHub Actions Prototype checks：远端数据回归和浏览器回归。', 12.5, False),
    ('Pillow / python-pptx / Poppler：媒体元数据、PPT 生成和 PDF 视觉检查。', 12.5, False),
])

s = new_slide(prs)
header(s, '测试结果逐项说明', '结果、覆盖内容和证据文件对应到具体方法')
rows = [
    ('数据与规则', 'Node.js test', '存储回退、双写回滚、投票、赞踩、积分、匿名编号', '通过；storage / culture 原始测试'),
    ('认证与治理', 'Node.js HTTP API test', '校园身份注册、账号名密码登录、身份找回、登录锁定、密码修改、TOTP MFA、RBAC、校园身份字段映射、帖子 / 回复 / 私信举报、屏蔽、数据导出 / 注销、限流、通知、举报回执、链接安全', '通过；auth-service.test.cjs 23 项'),
    ('可访问性', 'Node.js DOM/文本检查', 'label、状态播报、键盘替代、time、举报安全分类、账号入口、服务端社交与管理入口', '通过；accessibility.test.cjs 9 项'),
    ('功能回归', 'Playwright', '69 项 × Chromium / Edge / Firefox', '207 项通过，覆盖业务闭环和异常路径'),
    ('连续操作', 'Playwright soak', '详情、收藏、返回、搜索、管理往返', '历史 600 秒 / 791 轮，页面异常 0'),
    ('质量安全', 'Semgrep / ESLint / CodeQL', '规则扫描、JS 质量、Actions 和数据流风险', '原始 JSON / SARIF 归档，0 findings'),
]
y = 1.35
for name, tool, scope, result in rows:
    add_rect(s, 0.55, y, 12.2, 0.78, FAINT if int((y-1.35)/0.82) % 2 == 0 else WHITE, LINE)
    add_text(s, 0.75, y+0.13, 1.55, 0.45, [(name, 12.5, True, BLUE)])
    add_text(s, 2.4, y+0.13, 2.05, 0.45, [(tool, 11.5, False, INK)])
    add_text(s, 4.55, y+0.13, 4.25, 0.45, [(scope, 11.5, False, INK)])
    add_text(s, 8.95, y+0.13, 3.55, 0.45, [(result, 11.5, False, INK)])
    y += 0.86

s = new_slide(prs)
header(s, 'Agent 工作流与仓库钩子', '自动化工具只执行可验证命令，结果回到代码、测试和交付材料')
add_svg(s, ROOT / 'Review3' / 'diagrams' / 'fig-05-test-evidence.svg', 0.45, 1.35, 7.35, 5.8)
add_rect(s, 8.05, 1.35, 4.75, 5.8, FAINT, LINE)
bullets(s, 8.35, 1.7, 4.15, 4.9, [
    ('工作流：读取约束 → 检查 git status → 一个功能切片 → 相关测试 → diff --check → 更新文档 → Conventional Commit → push → 核对远端 SHA → 查看 CI。', 12, False),
    ('仓库钩子：pre-commit 负责基础检查；GitHub Actions 负责 data-regression 和 browser-regression。', 12, False),
    ('Agent 命令入口：node --test、python -m unittest、gh run watch、git diff --check、python generate_deck.py。', 12, False),
    ('Agent 不把历史截图、旧版本结果或 Cloud 失败状态改写成当前通过结果。', 12, False),
    ('PPT、Markdown、截图和 JSON/SARIF 都从已验证结果生成或索引。', 12, False),
])

s = new_slide(prs)
header(s, '已实现、未实现与仓库所有者权限', '仓库内能力直接完成，只有仓库所有者权限才能改的项目单独列出')
for x, fill, title, color in [(0.55, RGBColor(0xE9, 0xF5, 0xEE), '已实现', RGBColor(0x1E, 0x7A, 0x4A)), (4.7, RGBColor(0xFF, 0xF5, 0xE6), '尚未接入', RGBColor(0xA4, 0x6B, 0x00)), (8.85, RGBColor(0xF0, 0xF2, 0xFA), '仓库所有者权限', NAVY)]:
    add_rect(s, x, 1.3, 3.95, 5.85, fill, LINE)
    add_text(s, x+0.25, 1.55, 3.4, 0.35, [(title, 18, True, color)])
bullets(s, 0.8, 2.0, 3.4, 4.7, ['搜索、分页、详情、发帖、回复、收藏、投票、积分', '举报、隐藏 / 恢复、账号限制 / 恢复、审计、申诉', '密码登录、会话、会话撤销、失败锁定、RBAC、屏蔽', '数据导出 / 注销、私信通知、异常恢复、窄屏、键盘'], 12)
bullets(s, 4.95, 2.0, 3.4, 4.7, ['完整前后端论坛业务闭环仍保留 localStorage 演示模式', '真实 PostgreSQL 事务、备份恢复和并发压测属于部署验收', '人工值班升级、私信举报和持续骚扰合并处理属于运营流程', '校园统一身份认证、生产邮件投递、MFA 人工恢复、证据长期保全属于接入项'], 12)
bullets(s, 9.1, 2.0, 3.35, 4.7, ['GitHub Actions Secret、环境保护和分支保护', 'SonarQube Cloud 项目授权与 Token', '生产 PostgreSQL、SSO、TLS 和环境变量', '生产值班、备份、告警和审计留存', '真实设备、屏幕阅读器和并发环境'], 12)

# ---------------------------------------------------------------- 结尾前交付矩阵
s = new_slide(prs)
header(s, '最终交付内容', '代码、功能、测试、证据和演示材料一一对应')
deliver = [
    ('功能', '搜索、版块、分页、详情、发帖、回复、收藏、投票、积分、特色内容'),
    ('治理', '举报去重、高风险升级、帖子 / 回复隐藏恢复、账号限制恢复、审计、会话撤销、私信通知'),
    ('设计', '分层架构、使用者泳道、治理泳道、异常恢复、数据与状态边界'),
    ('测试', 'Node 与服务端 69/69；仓储 7/7；组合 76/76；Chromium / Edge / Firefox 各 69/69；异常与窄屏覆盖'),
    ('质量', 'Semgrep、ESLint、CodeQL 原始 JSON / SARIF；SonarQube 配置说明'),
    ('演示', 'README、场景目录、8 帧演示路径、GIF、最终 PPT、Lab 审计'),
]
for i, (a, b) in enumerate(deliver):
    y = 1.35 + i * 0.82
    add_rect(s, 0.8, y, 1.65, 0.58, NAVY if i % 2 == 0 else BLUE, None)
    add_text(s, 0.95, y + 0.16, 1.35, 0.25, [(a, 14, True, WHITE)], align=PP_ALIGN.CENTER)
    add_rect(s, 2.65, y, 9.85, 0.58, FAINT if i % 2 == 0 else WHITE, LINE)
    add_text(s, 2.9, y + 0.14, 9.35, 0.3, [(b, 13, False, INK)])
# ---------------------------------------------------------------- 结尾
s = new_slide(prs)
add_rect(s, 0, 0, 13.333, 7.5, NAVY)
add_text(s, 0.8, 2.4, 11.7, 0.9, [('感谢评审', 40, True, WHITE)])
add_text(s, 0.82, 3.5, 11.7, 1.6, [
    ('完整源码、测试、缺陷、质量结果和项目记录均归档于仓库 Review3/ 目录', 18, False, RGBColor(0xC9, 0xD5, 0xE3)),
])
add_text(s, 0.82, 6.3, 11.7, 0.4, [('校园讨论区 · Review 3 最终成果', 13, False, RGBColor(0x8F, 0xA3, 0xB8))])

prs.save(OUT)
print(f'Deck written: {OUT} ({OUT.stat().st_size / 1024:.0f} KiB, {len(prs.slides.__iter__.__self__._sldIdLst)} slides)')
