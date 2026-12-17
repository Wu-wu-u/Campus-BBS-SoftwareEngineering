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
OUT = ROOT / 'Review3' / 'Review3-原型与测试-最终成果.pptx'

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
    ratio = min(max_w / w, max_h / h)
    wpx, hpx = int(w * ratio), int(h * ratio)
    slide.shapes.add_picture(str(path), Inches(x), Inches(y), width=Emu(int(wpx * 9525)), height=Emu(int(hpx * 9525)))
    return wpx / 96, hpx / 96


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
    ('3 浏览器', '历史基线各 60；本轮 Chromium 61'),
]
for i, (k, v) in enumerate(cards):
    x = 0.55 + i * 3.12
    add_rect(s, x, 1.4, 2.95, 2.0, FAINT, LINE)
    add_text(s, x + 0.2, 1.6, 2.55, 0.5, [(k, 20, True, BLUE)])
    add_text(s, x + 0.2, 2.25, 2.55, 1.0, [(v, 13, False, MUTE)])
add_text(s, 0.55, 3.7, 12.2, 2.6, [
    ('定位', 18, True, INK),
    ('\n一个"轻发布、重讨论、有秩序"的校园论坛：发布与回复不设单帖数量限制，重点防的是刷评、灌水与举报轰炸；', 15, False, MUTE),
    ('匿名采用"同账号同一天同号"，既保留交流感，又写清隐私边界；积分只用于校园互助，不构成"买权力"。', 15, False, MUTE),
])

# ---------------------------------------------------------------- 系统架构
def layer(y, title, desc, fill, text=WHITE):
    add_rect(s, 0.9, y, 11.5, 0.98, fill)
    add_text(s, 1.15, y + 0.08, 3.0, 0.82, [(title, 17, True, text)])
    add_text(s, 4.25, y + 0.08, 8.0, 0.82, [(desc, 12.5, False, text)])


s = new_slide(prs)
header(s, '系统架构', '五层结构：表现层 · 规则层 · 存储层 · 测试层 · 计划中的服务端')
layer(1.35, '表现层', '单页 HTML：信息流 / 详情 / 发帖·回复 / 管理台 / 积分', NAVY)
layer(2.48, '规则层', 'culture.js + 内联逻辑：投票·赞踩 · 积分账本 · 匿名编号 · 限流防刷', BLUE)
layer(3.61, '存储层', 'localStorage + 结构校验 + 双写回滚：帖子/回复/收藏/举报/积分流水', RGBColor(0x2B, 0x6F, 0x6F))
layer(4.74, '测试层', '可复跑：Node 数据层 30 · 三浏览器历史基线各 60 · 本轮 Chromium 61', RGBColor(0x8A, 0x6D, 0x3B))
layer(5.87, '计划服务端', 'Review 1/2 承诺（尚未运行）：PostgreSQL schema · HTTP API · RBAC · 审计', RGBColor(0x7A, 0x3E, 0x6E))
for y in (2.33, 3.46, 4.59, 5.72):
    add_text(s, 6.35, y, 0.6, 0.3, [('▼', 14, True, MUTE)], align=PP_ALIGN.CENTER)
add_text(s, 0.9, 7.0, 11.5, 0.4,
         [('虚线之上为已运行并验证的原型；虚线之下为设计草案，交付时明确区分，不把 SQL 草案写成可运行系统。', 12, False, MUTE)])

# ---------------------------------------------------------------- 功能地图
s = new_slide(prs)
header(s, '功能地图与组织架构', '所有能力按使用者 / 管理者两类身份组织，数据层与规则层分离')
add_rect(s, 0.55, 1.4, 6.0, 5.0, FAINT, LINE)
add_text(s, 0.75, 1.55, 5.6, 0.4, [('使用者端', 18, True, BLUE)])
bullets(s, 0.75, 2.1, 5.6, 4.2, [
    ('浏览 / 搜索 / 收藏 / 十大讨论榜', 14, False),
    ('发帖（分类·匿名·草稿·投票）', 14, False),
    ('回复、楼内引用、主楼与评论编辑', 14, False),
    ('点赞点踩、赠送积分、公益目标', 14, False),
    ('物品收出、教程、观影/观赛评论楼', 14, False),
])
add_rect(s, 6.85, 1.4, 6.0, 5.0, FAINT, LINE)
add_text(s, 7.05, 1.55, 5.6, 0.4, [('管理者端', 18, True, NAVY)])
bullets(s, 7.05, 2.1, 5.6, 4.2, [
    ('举报处理（隐藏 / 驳回 / 恢复）', 14, False),
    ('内容管理、分类目录与计数', 14, False),
    ('账号禁言 / 恢复，审计痕迹', 14, False),
    ('双写失败回滚 + 状态一致性', 14, False),
    ('（演示为本地角色切换，无真实鉴权）', 12, False),
])
add_text(s, 0.55, 6.55, 12.2, 0.5, [('组织架构：单页 HTML 原型 + 规则模块（投票/评价/积分）+ 可复跑测试脚本 + 数据库草案（PostgreSQL）', 13, False, MUTE)])

# ---------------------------------------------------------------- 信息流
s = new_slide(prs)
header(s, '信息流与检索', '9 版块、全文搜索、收藏筛选、按领域分区的十大讨论榜')
add_image_fit(s, SHOTS / 'final-nine-boards-focus.png', 0.55, 1.35, 6.1, 3.1)
add_text(s, 0.55, 4.55, 6.1, 0.4, [('9 版块信息流与侧栏入口', 13, False, MUTE)])
add_image_fit(s, SHOTS / 'final-search.png', 6.85, 1.35, 5.9, 3.1)
add_text(s, 6.85, 4.55, 5.9, 0.4, [('关键词搜索（中文组词保护、焦点保留）', 13, False, MUTE)])
add_image_fit(s, SHOTS / 'final-top-ten.png', 0.55, 5.1, 12.2, 2.0)
add_text(s, 0.55, 7.15, 12.2, 0.3, [('十大讨论榜：近 7×24 小时，科技与学术 3 / 校园生活 4 / 文学与社群 3 席，同领域按有效回复、时间、编号排序', 12, False, MUTE)])

# ---------------------------------------------------------------- 内容创作
s = new_slide(prs)
header(s, '内容创作与交流', '发帖、回复、楼内引用、编辑、草稿恢复')
add_image_fit(s, SHOTS / 'draft-restored.png', 0.55, 1.35, 6.0, 3.0)
add_text(s, 0.55, 4.4, 6.0, 0.4, [('发帖表单：分类 · 匿名 · 草稿保留', 13, False, MUTE)])
add_image_fit(s, SHOTS / 'final-anonymous-quote.png', 6.85, 1.35, 5.9, 3.0)
add_text(s, 6.85, 4.4, 5.9, 0.4, [('楼内引用回复 + 匿名编号展示', 13, False, MUTE)])
add_rect(s, 0.55, 5.0, 12.2, 1.9, FAINT, LINE)
bullets(s, 0.75, 5.15, 11.9, 1.7, [
    ('主楼与评论支持本人编辑；编辑与发布共用同一套校验与保存失败回滚。', 14, False),
    ('草稿在页面内往返保留、提交后清空；中文输入法组词完成后才触发搜索。', 14, False),
])

# ---------------------------------------------------------------- 校园文化建设
s = new_slide(prs)
header(s, '校园文化建设', '投票、点赞点踩、积分、公益目标')
add_image_fit(s, SHOTS / 'final-poll-reaction.png', 0.55, 1.35, 6.0, 2.9)
add_text(s, 0.55, 4.3, 6.0, 0.4, [('投票（一账号一票，可改选）与赞踩', 13, False, MUTE)])
add_image_fit(s, SHOTS / 'final-points-goal.png', 6.85, 1.35, 5.9, 2.9)
add_text(s, 6.85, 4.3, 5.9, 0.4, [('积分收支与公益目标支持', 13, False, MUTE)])
add_rect(s, 0.55, 4.9, 12.2, 2.2, FAINT, LINE)
bullets(s, 0.75, 5.05, 11.9, 2.0, [
    ('积分获得：发帖 +2、回复 +1、教程被认可、失物互助完成；使用：赠送给他人 / 支持公益目标。', 14, False),
    ('赠送积分仅在"非匿名、其他账号"的帖子出现，避免通过收款人反推匿名作者；每天赠送次数受限。', 14, False),
])

# ---------------------------------------------------------------- 特色内容形态
s = new_slide(prs)
header(s, '特色内容形态', '物品收出、校园教程、实时观影 / 观赛评论楼')
rows = [
    ('final-item.png', '物品收出（求购 / 转让 / 寻物 / 招领，状态可切换）'),
    ('final-tutorial.png', '校园教程（可被认可为积分贡献）'),
    ('final-live.png', '观影 / 观赛评论楼（演示本地互动，服务端需实时通道）'),
]
for i, (img, cap) in enumerate(rows):
    x = 0.55 + i * 4.15
    add_image_fit(s, SHOTS / img, x, 1.4, 3.95, 3.4)
    add_text(s, x, 4.9, 3.95, 1.2, [(cap, 13, False, MUTE)])

# ---------------------------------------------------------------- 账号与治理
s = new_slide(prs)
header(s, '账号与内容治理', '演示账号切换、禁言/恢复、举报处理、分类目录')
add_image_fit(s, SHOTS / 'final-account-controls-focus.png', 0.55, 1.35, 6.0, 3.0)
add_text(s, 0.55, 4.4, 6.0, 0.4, [('账号管理：禁言 / 恢复 + 审计', 13, False, MUTE)])
add_image_fit(s, SHOTS / 'moderator-reports.png', 6.85, 1.35, 5.9, 3.0)
add_text(s, 6.85, 4.4, 5.9, 0.4, [('管理者举报处理工作台', 13, False, MUTE)])
add_rect(s, 0.55, 5.0, 12.2, 1.9, FAINT, LINE)
bullets(s, 0.75, 5.15, 11.9, 1.7, [
    ('管理者入口是"本地角色演示"，不是真实登录或权限控制；正式系统需服务端鉴权、审计与并发控制。', 14, False),
    ('隐藏/恢复与举报状态双向同步；第二次写入失败会回滚并核对两份存储值。', 14, False),
])

# ---------------------------------------------------------------- 健壮性与隐私
s = new_slide(prs)
header(s, '健壮性与隐私设计', '针对刷评、灌水、举报轰炸与异常数据的客户端防护')
add_rect(s, 0.55, 1.4, 6.0, 5.0, FAINT, LINE)
add_text(s, 0.75, 1.55, 5.6, 0.4, [('防滥用', 18, True, BLUE)])
bullets(s, 0.75, 2.1, 5.6, 4.2, [
    ('发帖/举报按账号限频，重复内容去重', 14, False),
    ('回复不设单帖数量上限，只防账号跨楼高频刷屏', 14, False),
    ('输入长度、空记录、超大本地数据回退', 14, False),
    ('管理双写失败回滚，状态与举报历史一致', 14, False),
])
add_rect(s, 6.85, 1.4, 6.0, 5.0, FAINT, LINE)
add_text(s, 7.05, 1.55, 5.6, 0.4, [('隐私边界', 18, True, NAVY)])
bullets(s, 7.05, 2.1, 5.6, 4.2, [
    ('匿名同账号同一天同号，公开声明会关联当天内容', 14, False),
    ('赠送积分不与匿名内容交叉，避免反推身份', 14, False),
    ('数据仅存本浏览器；本地限流不抗真实攻击', 14, False),
    ('生产需服务端限流、去重、RBAC 与审计', 14, False),
])

# ---------------------------------------------------------------- 测试体系
s = new_slide(prs)
header(s, '测试体系', '数据层 + 三浏览器回归 + 连续操作，全部可复跑')
chart_data = CategoryChartData()
chart_data.categories = ['数据层', 'Chromium', 'Edge', 'Firefox']
chart_data.add_series('通过用例', (30, 61, 60, 60))
chart = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.7), Inches(1.6), Inches(5.6), Inches(4.4), chart_data).chart
chart.has_legend = False
plot = chart.plots[0]
plot.has_data_labels = True
plot.gap_width = 120
series = plot.series[0]
series.format.fill.solid()
series.format.fill.fore_color.rgb = BLUE
add_text(s, 0.7, 6.2, 5.6, 0.4, [('数据层 30；历史三浏览器基线各 60；本轮 Chromium 61', 13, False, MUTE)])
add_rect(s, 6.6, 1.6, 6.2, 4.4, FAINT, LINE)
add_text(s, 6.8, 1.75, 5.9, 0.4, [('连续操作稳定性', 16, True, INK)])
bullets(s, 6.8, 2.25, 5.8, 3.6, [
    ('600.6 秒完成 791 个完整循环', 14, False),
    ('页面异常 0；结束状态 14 帖 / 0 收藏', 14, False),
    ('交互 p95 全部低于探索性 2000ms 阈值', 14, False),
    ('手势经 Chromium 合成事件验证，实机待复演', 13, False),
])

# ---------------------------------------------------------------- 质量门禁
s = new_slide(prs)
header(s, '代码质量门禁', 'SonarQube 实际扫描、修复与复扫')
cd = CategoryChartData()
cd.categories = ['Bugs', '漏洞', '代码异味', '重复率%']
cd.add_series('首扫', (0, 2, 0, 0))
cd.add_series('修复后', (0, 0, 0, 0))
ch = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.7), Inches(1.6), Inches(5.6), Inches(4.4), cd).chart
ch.has_legend = True
ch.legend.position = XL_LEGEND_POSITION.BOTTOM
ch.legend.include_in_layout = False
add_text(s, 0.7, 6.2, 5.6, 0.4, [('漏洞 2→0，两条问题 CLOSED / FIXED', 13, False, MUTE)])
add_rect(s, 6.6, 1.6, 6.2, 4.4, FAINT, LINE)
add_text(s, 6.8, 1.75, 5.9, 0.4, [('质量门禁', 16, True, INK)])
bullets(s, 6.8, 2.25, 5.8, 3.6, [
    ('6 条明确门禁条件全部 PASSED', 14, False),
    ('覆盖 Bug / 漏洞 / 异味 / 重复率', 14, False),
    ('SonarQube Cloud 网站版待项目接入', 13, False),
    ('历史本机扫描保留为版本证据', 13, False),
])

# ---------------------------------------------------------------- 工程优势
s = new_slide(prs)
header(s, '工程优势', '相比一般课程原型，我们多做到了什么')
rows = [
    ('证据可复现', '一般原型只看截图', '测试脚本入库，一条命令在三浏览器复跑'),
    ('失败可恢复', '存储坏了页面崩掉', '坏数据回退、双写失败回滚、状态一致'),
    ('质量有门禁', '只讲"功能跑通了"', '本机历史扫描有证据；Cloud 待配置'),
    ('交互有边界', '只做正常路径', '空态、限频、误触、焦点、触控尺寸全覆盖'),
    ('交付可审计', '需求与实现脱节', '评分表逐项 + Review1/2 承诺映射清单'),
]
y = 1.4
for k, a, b in rows:
    add_rect(s, 0.55, y, 2.6, 1.0, FAINT, LINE)
    add_text(s, 0.7, y + 0.25, 2.35, 0.5, [(k, 16, True, NAVY)])
    add_rect(s, 3.15, y, 4.5, 1.0, WHITE, LINE)
    add_text(s, 3.3, y + 0.28, 4.25, 0.5, [(a, 13, False, MUTE)])
    add_rect(s, 7.65, y, 5.15, 1.0, WHITE, LINE)
    add_text(s, 7.8, y + 0.28, 4.9, 0.5, [(b, 13, False, INK)])
    y += 1.12

# ---------------------------------------------------------------- Lab 检查点闭环
s = new_slide(prs)
header(s, 'Lab 检查点闭环', '评分表共 15 项：原型系统 8 项，系统测试 7 项；状态按证据强度表述')
checkpoint_rows = [
    ('原型系统', '8 项', '功能 / 界面 / 安全 / 可靠性 / 质量 / 注释 / 帮助 / 其他', '部分完成，原型级证据齐全'),
    ('系统测试', '7 项', '单元 / 功能 / 性能 / 稳定性 / 总结 / 缺陷 / 其他', '部分完成，服务端与正式并发仍缺'),
    ('过程交付', '附加要求', 'Git 历史 / Markdown / PPT / AI 说明 / 原始对话', '原始 AI 对话、Cloud 配置和外部留档待补'),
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
add_text(s, 0.65, 6.2, 12.0, 0.55, [('结论：已交付可复跑的本地原型闭环；不把前端演示、历史扫描或旧版长稳结果写成生产系统全部通过。', 15, True, RED)])

# ---------------------------------------------------------------- 演示
s = new_slide(prs)
header(s, '现场演示', '一张 GIF 走通：浏览 → 搜索 → 十大 → 详情 → 赞踩 → 回复 → 管理')
add_image_fit(s, SHOTS / 'campus-bbs-demo.gif', 0.9, 1.4, 5.5, 4.0)
add_text(s, 0.9, 5.5, 5.5, 0.4, [('光标标注的演示 GIF（8 帧，约 395 KiB）', 13, False, MUTE)])
add_rect(s, 6.8, 1.4, 5.7, 4.5, FAINT, LINE)
add_text(s, 7.0, 1.55, 5.4, 0.4, [('启动与复跑', 16, True, INK)])
bullets(s, 7.0, 2.05, 5.3, 3.6, [
    ('打开 assets/UI原型/index.html 即可演示', 14, False),
    ('node --test Review3/tests/*.test.cjs', 13, False),
    ('python Review3/tests/browser_regression.py', 13, False),
    ('python Review3/tests/capture_demo_gif.py', 13, False),
    ('数据仅存本浏览器，可一键重置', 13, False),
])

# ---------------------------------------------------------------- 结尾
s = new_slide(prs)
add_rect(s, 0, 0, 13.333, 7.5, NAVY)
add_text(s, 0.8, 2.4, 11.7, 0.9, [('感谢评审', 40, True, WHITE)])
add_text(s, 0.82, 3.5, 11.7, 1.6, [
    ('完整源码、测试、缺陷、质量门禁与 AI 使用记录均归档于仓库 Review3/ 目录', 18, False, RGBColor(0xC9, 0xD5, 0xE3)),
])
add_text(s, 0.82, 6.3, 11.7, 0.4, [('校园讨论区 · Review 3 最终成果', 13, False, RGBColor(0x8F, 0xA3, 0xB8))])

prs.save(OUT)
print(f'Deck written: {OUT} ({OUT.stat().st_size / 1024:.0f} KiB, {len(prs.slides.__iter__.__self__._sldIdLst)} slides)')
