from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt


SOURCE = Path("/mnt/c/Users/mi/Desktop/Agent原生软件底座_BP_版_v4_核心团队.pptx")
OUTPUT = Path("/mnt/c/Users/mi/Desktop/Agent原生软件底座_4分钟路演版_v1.pptx")

W = 13.333
H = 7.5

LIGHT = "FBF8F1"
WHITE = "FFFDF8"
DARK = "0B1733"
DARK_CARD = "13213F"
DARK_CARD_2 = "172746"
TEXT = "182033"
MUTED = "6F6C66"
GOLD = "D2AE52"
GOLD_PALE = "E8D69D"
GREEN = "1F6653"
RED = "A34B43"
BLUE = "355C8A"
LINE = "DDD6C8"
LINE_DARK = "2A3957"
PALE_GOLD = "F2E7C4"
SOFT_GREEN = "E8F0EA"
SOFT_RED = "F4E8E5"
SOFT_BLUE = "E7EDF4"
SOFT_GRAY = "EFEBE3"

SERIF = "Noto Serif SC"
SANS = "Noto Sans SC"


def rgb(value):
    return RGBColor.from_string(value)


def remove_all_slides(prs):
    sld_id_lst = prs.slides._sldIdLst
    for sld_id in list(sld_id_lst):
        prs.part.drop_rel(sld_id.rId)
        sld_id_lst.remove(sld_id)


def set_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = rgb(color)


def add_rect(slide, x, y, w, h, fill, line=None, radius=False):
    shape_type = MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE if radius else MSO_AUTO_SHAPE_TYPE.RECTANGLE
    shape = slide.shapes.add_shape(
        shape_type, Inches(x), Inches(y), Inches(w), Inches(h)
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = rgb(fill)
    if line:
        shape.line.color.rgb = rgb(line)
        shape.line.width = Pt(0.7)
    else:
        shape.line.fill.background()
    return shape


def add_rule(slide, x, y, w, color, h=0.012):
    return add_rect(slide, x, y, w, h, color)


def add_text(
    slide,
    x,
    y,
    w,
    h,
    text,
    size=12,
    color=TEXT,
    font=SANS,
    bold=False,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    margin=0,
    fit=False,
    line_spacing=1.05,
):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = Inches(margin)
    tf.vertical_anchor = valign
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE if fit else MSO_AUTO_SIZE.NONE
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    run = p.add_run()
    run.text = text
    run.font.name = font
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = rgb(color)
    return box


def add_rich_text(
    slide,
    x,
    y,
    w,
    h,
    runs,
    size=28,
    font=SERIF,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    fit=False,
    line_spacing=1.0,
):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = valign
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE if fit else MSO_AUTO_SIZE.NONE
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    for content, color, bold in runs:
        run = p.add_run()
        run.text = content
        run.font.name = font
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.color.rgb = rgb(color)
    return box


def add_header(slide, page, section, total=12, dark=False):
    color = GOLD_PALE if dark else MUTED
    add_text(slide, 0.78, 0.24, 2.8, 0.18,
             "A  G  E  N  T  -  N  A  T  I  V  E", 6.5, color, SANS, True)
    add_text(slide, 5.35, 0.24, 2.6, 0.18,
             section.upper(), 6.3, color, SANS, False, PP_ALIGN.CENTER)
    add_text(slide, 11.72, 0.24, 0.82, 0.18,
             f"{page:02d} / {total:02d}", 6.3, color, SANS, False, PP_ALIGN.RIGHT)
    add_rule(slide, 0.78, 0.50, 11.76, LINE_DARK if dark else LINE, 0.008)


def add_title(slide, title, subtitle, page, section, dark=False, accent=None):
    add_header(slide, page, section, dark=dark)
    base = WHITE if dark else TEXT
    add_text(slide, 0.78, 0.72, 11.7, 0.54,
             title, 25.5, accent or base, SERIF, True, fit=True)
    if subtitle:
        add_text(slide, 0.80, 1.33, 11.35, 0.38,
                 subtitle, 8.3, GOLD_PALE if dark else MUTED, SANS, False, fit=True)


def add_footer(slide, text, dark=False, accent=False):
    color = GOLD_PALE if accent else ("C6CBD5" if dark else MUTED)
    add_rule(slide, 0.78, 7.03, 11.76, LINE_DARK if dark else LINE, 0.008)
    add_text(slide, 0.78, 7.10, 11.76, 0.16,
             text, 6.5, color, SANS, False, fit=True)


def add_chip(slide, x, y, w, text, fill=WHITE, color=TEXT, line=LINE, size=7.2, bold=True):
    add_rect(slide, x, y, w, 0.36, fill, line, radius=True)
    add_text(slide, x + 0.06, y + 0.09, w - 0.12, 0.16,
             text, size, color, SANS, bold, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)


def add_arrow(slide, x, y, w=0.42, color=GOLD, size=16):
    add_text(slide, x, y, w, 0.40, "→", size, color, SANS, True,
             PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)


def add_metric_card(slide, x, y, w, h, metric, label, body, accent, dark=False):
    fill = DARK_CARD if dark else WHITE
    line = LINE_DARK if dark else LINE
    add_rect(slide, x, y, w, h, fill, line)
    add_rule(slide, x, y, w, accent, 0.028)
    add_text(slide, x + 0.18, y + 0.22, w - 0.36, 0.55,
             metric, 22.5, accent if dark else TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.18, y + 0.88, w - 0.36, 0.25,
             label, 8.2, WHITE if dark else TEXT, SANS, True, fit=True)
    add_text(slide, x + 0.18, y + 1.25, w - 0.36, h - 1.40,
             body, 7.6, "C6CBD5" if dark else MUTED, SANS, False, fit=True, line_spacing=1.10)


prs = Presentation(SOURCE)
remove_all_slides(prs)
blank = prs.slide_layouts[0]


# 01 — Cover
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_text(slide, 0.78, 0.36, 4.3, 0.18,
         "A  G  E  N  T  -  N  A  T  I  V  E    O  S", 6.6, GOLD_PALE, SANS, True)
add_text(slide, 9.55, 0.36, 2.95, 0.18,
         "4-MINUTE PITCH  ·  PRE-SEED  ·  2026", 6.3, GOLD_PALE, SANS, True, PP_ALIGN.RIGHT)
add_text(slide, 0.82, 1.10, 3.0, 0.20,
         "——  核 心 愿 景", 7.0, GOLD, SANS, True)
add_rich_text(
    slide, 0.80, 1.52, 10.8, 2.20,
    [
        ("让 Agent 不再停留在\n对话框里，\n", WHITE, True),
        ("而是真正进入工作。", GOLD, True),
    ],
    30.5, SERIF, line_spacing=1.02,
)
add_text(slide, 0.82, 4.28, 9.5, 0.35,
         "Agent 原生软件底座  ·  垂直工作流工厂  ·  软硬件一体化", 9.0, "C6CBD5", SANS)
add_rect(slide, 0.82, 5.18, 10.95, 0.92, DARK_CARD, LINE_DARK)
add_text(slide, 1.10, 5.42, 10.38, 0.42,
         "不是再做一个 AI 工具，而是重做 Agent 时代的软件底座。",
         16.0, WHITE, SERIF, True, fit=True)
add_rule(slide, 0.82, 6.70, 11.68, LINE_DARK, 0.01)
add_text(slide, 0.82, 6.84, 6.0, 0.18,
         "INVESTOR & STRATEGIC PARTNER DECK", 6.6, "C6CBD5", SANS, True)
add_text(slide, 10.25, 6.84, 2.25, 0.18,
         "CONFIDENTIAL", 6.6, GOLD_PALE, SANS, True, PP_ALIGN.RIGHT)


# 02 — Opening thesis
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "软件正在进入 Agent 原生时代",
          "模型已经能生成结果，软件却仍然以“人点击、AI 外挂”为基本前提。",
          2, "WHY NOW")
add_rich_text(
    slide, 0.80, 1.95, 7.1, 2.55,
    [
        ("今天要讲的，\n", TEXT, True),
        ("不是再做一个 AI 工具，\n", GOLD, True),
        ("而是重做 Agent 时代\n的软件底座。", TEXT, True),
    ],
    27.0, SERIF, line_spacing=1.03,
)
add_rect(slide, 8.45, 1.95, 3.80, 3.76, WHITE, LINE)
add_text(slide, 8.72, 2.20, 3.25, 0.18, "今天的主流链路", 6.5, MUTED, SANS, True)
add_text(slide, 8.72, 2.62, 3.25, 0.30, "旧软件", 15.0, TEXT, SERIF, True)
add_text(slide, 8.72, 2.98, 3.25, 0.22, "为人的点击与界面操作设计", 7.5, MUTED, SANS)
add_arrow(slide, 9.93, 3.30, 0.55, RED, 15)
add_text(slide, 8.72, 3.72, 3.25, 0.30, "Agent 外挂", 15.0, TEXT, SERIF, True)
add_text(slide, 8.72, 4.08, 3.25, 0.22, "依赖 MCP / 插件 / 截图转述", 7.5, MUTED, SANS)
add_arrow(slide, 9.93, 4.40, 0.55, RED, 15)
add_rect(slide, 8.72, 4.88, 3.25, 0.52, SOFT_RED)
add_text(slide, 8.87, 5.03, 2.95, 0.20, "项目链路在修改、协作与资源处断裂",
         7.3, RED, SANS, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_rect(slide, 0.80, 5.70, 7.08, 0.62, PALE_GOLD)
add_text(slide, 1.05, 5.86, 6.58, 0.25,
         "模型在进化；软件执行层，仍停在上一代。",
         11.0, TEXT, SERIF, True, fit=True)
add_footer(slide, "核心判断：价值将从“生成内容”向“完成复杂工作”迁移。")


# 03 — Pain points
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "五个断点，让复杂项目停在 60 分",
          "项目一旦变重，生成速度不是瓶颈；状态、修改、协作、行业深度和资源才是。",
          3, "BROKEN LINKS")
pain = [
    ("01", "工具隔离", "Agent 只能外挂进入，无法原生读写软件状态。", GREEN),
    ("02", "修改断链", "人一修改，结果就回不到 Agent，只能截图重述。", GOLD),
    ("03", "上下文丢失", "版本、决策和素材分散，长周期协作持续失真。", RED),
    ("04", "通用不深", "一套界面服务所有场景，最终只能做最大公约数。", BLUE),
    ("05", "资源割裂", "软件与算力、显存、存储分离，重任务就阻塞。", "876A2F"),
]
for i, (num, heading, body, accent) in enumerate(pain):
    x = 0.80 + i * 2.35
    add_rect(slide, x, 2.05, 2.15, 3.65, WHITE, LINE)
    add_rule(slide, x, 2.05, 2.15, accent, 0.034)
    add_text(slide, x + 0.18, 2.28, 1.79, 0.18, num, 6.4, accent, SANS, True)
    add_text(slide, x + 0.18, 2.78, 1.79, 0.62, heading, 17.0, TEXT, SERIF, True, fit=True)
    add_rule(slide, x + 0.18, 3.57, 1.79, LINE, 0.008)
    add_text(slide, x + 0.18, 3.88, 1.79, 1.30, body, 8.2, MUTED, SANS, False, fit=True, line_spacing=1.13)
    add_text(slide, x + 0.18, 5.30, 1.79, 0.18, "→  链路断点", 6.2, accent, SANS, True)
add_rect(slide, 0.80, 5.96, 11.75, 0.63, DARK)
add_text(slide, 1.03, 6.12, 11.29, 0.26,
         "真正缺失的，不是又一个 Agent，而是把人的行业判断写回软件的机制。",
         11.3, WHITE, SERIF, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_footer(slide, "五个断点共同导致：前 60 分很快，后 40 分返工昂贵。")


# 04 — Six capabilities
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "一套底座，把过去断裂的链路连起来",
          "从 Agent 执行、人工修改、项目记忆到底层资源，六层能力共同交付一个可持续运营的系统。",
          4, "SOLUTION")
capabilities = [
    ("01", "Agent 原生执行", "直接读写软件内部状态，不再依赖界面截图。", GREEN),
    ("02", "生成—修改闭环", "AI 生成、人工微调、AI 再迭代，修改自动回流。", GOLD),
    ("03", "持久记忆与协作", "版本、决策和素材长期保留，团队 Agent 共享上下文。", RED),
    ("04", "垂直工作流编排", "针对影视、前端、电商等场景预置深度链路。", BLUE),
    ("05", "全链路资产可视", "剧本、人物、图片、代码与历史产物集中呈现。", "876A2F"),
    ("06", "软硬件资源调度", "上层任务直接调度算力、显存和存储，统一配额。", GREEN),
]
for i, (num, heading, body, accent) in enumerate(capabilities):
    row = i // 3
    col = i % 3
    x = 0.80 + col * 3.95
    y = 1.98 + row * 2.10
    add_rect(slide, x, y, 3.67, 1.78, WHITE, LINE)
    add_rule(slide, x, y, 3.67, accent, 0.028)
    add_text(slide, x + 0.18, y + 0.18, 0.42, 0.18, num, 6.4, accent, SANS, True)
    add_text(slide, x + 0.68, y + 0.16, 2.80, 0.32, heading, 13.0, TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.18, y + 0.75, 3.31, 0.68, body, 8.0, MUTED, SANS, False, fit=True, line_spacing=1.13)
    add_text(slide, x + 0.18, y + 1.48, 3.31, 0.14, "从工具能力 → 项目系统", 6.0, accent, SANS, True)
add_rect(slide, 0.80, 6.22, 11.75, 0.46, PALE_GOLD)
add_text(slide, 1.00, 6.33, 11.35, 0.21,
         "我们交付的不是一个文件，而是一个能继续完成工作的 Agent 生产系统。",
         10.0, TEXT, SERIF, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_footer(slide, "六层能力：执行 · 修改 · 记忆 · 工作流 · 资产 · 资源调度。")


# 05 — Differentiation
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "不是外挂，也不是通用聊天框",
          "与旧软件 + 插件、Workbody / Trework 等通用平台相比，我们的差异是“全链路完成度 × 垂直行业深度”。",
          5, "DIFFERENTIATION")
cols = [0.80, 2.25, 5.18, 8.12]
widths = [1.25, 2.73, 2.73, 4.43]
headers = ["对比维度", "旧软件 + 插件", "通用 Agent 平台", "AGENT-NATIVE OS"]
header_fills = [SOFT_GRAY, WHITE, WHITE, DARK]
header_colors = [MUTED, TEXT, TEXT, WHITE]
for x, w, text_value, fill, color in zip(cols, widths, headers, header_fills, header_colors):
    add_rect(slide, x, 1.97, w, 0.55, fill, LINE)
    add_text(slide, x + 0.10, 2.13, w - 0.20, 0.20,
             text_value, 7.3, color, SANS, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
rows = [
    ("执行", "人点击，Agent 外挂", "聊天框 + 工具调用", "Agent 直接读写内部状态"),
    ("修改", "人改后链路断开", "截图 / 重述 / 再生成", "人工修改自动回流 Agent"),
    ("项目", "文件、版本各自分散", "依赖上下文窗口", "持久记忆、版本与资产"),
    ("深度", "用户自己拼工具", "最大公约数", "垂直工作流 + 验收标准"),
    ("资源", "软件与硬件分离", "主要停留在软件层", "Token / 推理 / 存储统一调度"),
]
for r_idx, row in enumerate(rows):
    y = 2.52 + r_idx * 0.66
    for c_idx, (x, w, value) in enumerate(zip(cols, widths, row)):
        fill = SOFT_GRAY if c_idx == 0 else (SOFT_GREEN if c_idx == 3 else WHITE)
        color = GREEN if c_idx == 3 else (TEXT if c_idx == 0 else MUTED)
        add_rect(slide, x, y, w, 0.66, fill, LINE)
        add_text(slide, x + 0.10, y + 0.18, w - 0.20, 0.28,
                 value, 7.4 if c_idx else 7.8, color, SANS, c_idx in (0, 3),
                 PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_rect(slide, 0.80, 6.02, 11.75, 0.62, DARK)
add_text(slide, 1.02, 6.19, 11.31, 0.25,
         "根本差异：从执行、协作、工作流、资产到算力，一次打通全链路。",
         11.0, WHITE, SERIF, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_footer(slide, "我们不与大厂争通用入口；我们承接他们不愿做、做不快的垂直深活。")


# 06 — Market focus
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "从已验证的垂类切入，再复制到更多行业",
          "TAM 是所有可以被 AI 介入的知识工作；SAM 聚焦复杂生产场景；SOM 从我们交付最快的场景起步。",
          6, "MARKET FOCUS")
add_rect(slide, 0.80, 1.93, 11.75, 4.48, SOFT_GRAY, LINE)
add_text(slide, 1.05, 2.18, 1.0, 0.22, "TAM", 7.0, GOLD, SANS, True)
add_text(slide, 2.05, 2.12, 9.85, 0.34,
         "所有可以被 AI 介入的知识工作", 15.5, TEXT, SERIF, True, fit=True)
add_rect(slide, 1.68, 2.80, 10.00, 2.98, WHITE, LINE)
add_text(slide, 1.95, 3.04, 1.0, 0.22, "SAM", 7.0, GREEN, SANS, True)
add_text(slide, 2.95, 2.98, 8.20, 0.32,
         "长链路、重资产、人工修改密集的复杂生产场景", 13.0, TEXT, SERIF, True, fit=True)
market_chips = [
    (2.00, 3.58, 0.95, "办公"),
    (3.10, 3.58, 1.55, "AIGC 影视"),
    (4.80, 3.58, 1.10, "前后端"),
    (6.05, 3.58, 1.62, "内容 / SEO"),
    (7.82, 3.58, 0.92, "PPT"),
    (8.89, 3.58, 0.92, "设计"),
    (4.25, 4.04, 0.95, "游戏"),
    (5.38, 4.04, 1.30, "跨境电商"),
    (6.86, 4.04, 0.95, "ERP"),
]
for chip_x, chip_y, chip_w, chip in market_chips:
    add_chip(slide, chip_x, chip_y, chip_w, chip, LIGHT, TEXT, LINE, 6.8)
add_rect(slide, 3.20, 4.58, 7.00, 0.88, DARK)
add_text(slide, 3.46, 4.76, 0.85, 0.20, "SOM", 6.8, GOLD_PALE, SANS, True)
add_text(slide, 4.35, 4.68, 5.55, 0.34,
         "已验证、交付最快的垂类 Agent", 13.0, WHITE, SERIF, True, fit=True)
add_text(slide, 4.35, 5.10, 5.55, 0.18,
         "影视创作 · 内容分发 · 前端 · PPT · 游戏", 6.6, GOLD_PALE, SANS, True, fit=True)
add_text(slide, 1.10, 6.12, 11.15, 0.22,
         "先形成标杆  →  沉淀工作流 / Skill / 评测  →  复制到更多行业",
         8.3, GREEN, SANS, True, PP_ALIGN.CENTER, fit=True)
add_footer(slide, "选择标准：结果价值高 · 工作链路长 · 专家判断密集 · 可形成订阅 / FDE / API 收入。")


# 07 — Business model
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "两条收入主线，一个经验回流层",
          "面向个人按订阅与 Token 收费；面向企业按企业订阅与 FDE 部署收费；交付经验反哺场景优化。",
          7, "BUSINESS MODEL")
add_rect(slide, 0.80, 2.05, 4.48, 2.58, WHITE, LINE)
add_rule(slide, 0.80, 2.05, 4.48, GREEN, 0.032)
add_text(slide, 1.05, 2.27, 1.0, 0.18, "B2C", 6.8, GREEN, SANS, True)
add_text(slide, 1.05, 2.66, 3.98, 0.42, "个人订阅 + Token", 18.0, TEXT, SERIF, True, fit=True)
add_text(slide, 1.05, 3.25, 3.98, 0.66,
         "创作者与专业用户\n月度订阅 · 超额用量 · 高级垂直面板", 8.5, MUTED, SANS, False, fit=True, line_spacing=1.15)
add_text(slide, 1.05, 4.23, 3.98, 0.18, "回流：高频使用数据", 6.5, GREEN, SANS, True)

add_rect(slide, 7.25, 2.05, 5.30, 2.58, DARK, LINE_DARK)
add_rule(slide, 7.25, 2.05, 5.30, GOLD, 0.032)
add_text(slide, 7.52, 2.27, 1.0, 0.18, "B2B", 6.8, GOLD, SANS, True)
add_text(slide, 7.52, 2.66, 4.76, 0.42, "企业订阅 + FDE", 18.0, WHITE, SERIF, True, fit=True)
add_text(slide, 7.52, 3.25, 4.76, 0.66,
         "企业专属 Agent 工作系统\n业务流程 · 数据接入 · 工具集成 · 权限治理", 8.5, "C6CBD5", SANS, False, fit=True, line_spacing=1.15)
add_text(slide, 7.52, 4.23, 4.76, 0.18, "回流：高价值真实场景", 6.5, GOLD_PALE, SANS, True)

add_arrow(slide, 5.55, 2.92, 1.35, GOLD, 23)
add_rect(slide, 5.40, 3.54, 1.50, 0.48, PALE_GOLD)
add_text(slide, 5.53, 3.68, 1.24, 0.18, "同一底座", 6.6, TEXT, SANS, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)

add_rect(slide, 0.80, 5.02, 11.75, 1.18, SOFT_BLUE, LINE)
add_text(slide, 1.05, 5.25, 1.20, 0.18, "B2B2M", 6.8, BLUE, SANS, True)
add_text(slide, 2.22, 5.18, 3.10, 0.32, "模型厂商场景优化", 13.5, TEXT, SERIF, True, fit=True)
add_text(slide, 5.28, 5.20, 6.85, 0.45,
         "工作流经验、评测集和工具调用路径，反向帮助模型做行业场景优化。",
         8.0, MUTED, SANS, False, fit=True)
add_rect(slide, 0.80, 6.38, 11.75, 0.32, PALE_GOLD)
add_text(slide, 1.05, 6.45, 11.25, 0.16,
         "收费的是使用深度；沉淀的是行业能力。", 7.8, TEXT, SERIF, True, PP_ALIGN.CENTER, fit=True)
add_footer(slide, "B2C 提供规模 · B2B / FDE 提供深度 · 模型合作提供底层杠杆。")


# 08 — Traction
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_title(slide, "这不是一张停留在 PPT 里的蓝图",
          "过去两个月，底座已经在多个垂类工作流中验证开发速度与可复用性。",
          8, "VALIDATION", dark=True)
metrics = [
    ("7", "两个月内项目", "覆盖 Agent 化、内容工作流与垂类产品。", GREEN),
    ("4–5", "类垂直 Agent", "已完成或验证相近产品形态。", GOLD),
    ("2–3 天", "搭完工作链路", "通用 Agent + 分仓工具 + Skill + 前端。", RED),
    ("1–2 周", "MVP 可上线", "从需求、原型到可用产品的标准周期。", BLUE),
]
for i, item in enumerate(metrics):
    add_metric_card(slide, 0.80 + i * 2.95, 2.05, 2.73, 2.30, *item, dark=True)
add_text(slide, 0.82, 4.74, 2.6, 0.18, "已验证的垂类面板", 6.8, GOLD_PALE, SANS, True)
traction_chips = [
    ("影视创作", GREEN), ("自媒体分发", GOLD), ("前端制作", RED),
    ("PPT", BLUE), ("游戏创作", GREEN), ("ERP / 电商", GOLD),
]
for i, (text_value, accent) in enumerate(traction_chips):
    x = 0.80 + i * 1.95
    add_chip(slide, x, 5.07, 1.72, text_value, DARK_CARD_2, WHITE, accent, 6.8)
add_rect(slide, 0.80, 5.74, 11.75, 0.78, GOLD)
add_text(slide, 1.05, 5.94, 11.25, 0.34,
         "一个人完成过去产品、设计和全栈多人协作的工作，大幅减少沟通损耗。",
         12.0, DARK, SERIF, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_footer(slide, "已验证：前 80 分的架构与产品速度。", dark=True, accent=True)


# 09 — Core team
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_header(slide, 9, "CORE TEAM")
add_text(slide, 0.78, 0.90, 2.2, 0.20, "——  核 心 团 队", 7.0, GOLD, SANS, True)
add_rich_text(slide, 0.78, 1.20, 8.6, 0.60,
              [("三位核心，", TEXT, True), ("一套引擎。", GOLD, True)], 28.0, SERIF)
add_text(slide, 0.80, 1.90, 10.8, 0.30,
         "精简的 pre-seed 组织——围绕平台架构、行业交付与商业资本三件事建立核心责任制。",
         8.5, MUTED, SANS, False, fit=True)
fx, fy, fw, fh = 3.79, 2.42, 5.75, 1.16
add_rect(slide, fx, fy, fw, fh, DARK)
add_text(slide, fx + 0.24, fy + 0.19, fw - 0.48, 0.18,
         "CORE 01  ·  STRATEGY & ARCHITECTURE", 6.3, GOLD, SANS, True)
add_text(slide, fx + 0.24, fy + 0.47, fw - 0.48, 0.31,
         "创始人兼 CEO / 首席架构师", 18.0, WHITE, SERIF, True, fit=True)
add_text(slide, fx + 0.24, fy + 0.82, 2.75, 0.18,
         "Founder & CEO / Chief Architect", 6.8, GOLD_PALE, SANS, True, fit=True)
add_text(slide, fx + 3.00, fy + 0.82, fw - 3.24, 0.18,
         "产品方向 · 平台底座 · 整体架构 · 关键决策",
         6.5, "C6CBD5", SANS, False, PP_ALIGN.RIGHT, fit=True)
add_rect(slide, 6.655, 3.58, 0.012, 0.34, LINE)
add_rect(slide, 3.665, 3.91, 6.00, 0.012, LINE)
add_rect(slide, 3.665, 3.91, 0.012, 0.27, LINE)
add_rect(slide, 9.653, 3.91, 0.012, 0.27, LINE)

def add_team_card(x, accent, number, label, title, english, body, tags):
    y, w, h = 4.18, 5.73, 2.30
    add_rect(slide, x, y, w, h, WHITE, LINE)
    add_rule(slide, x, y, w, accent, 0.032)
    add_text(slide, x + 0.22, y + 0.20, 0.70, 0.18, f"CORE {number}", 6.2, accent, SANS, True)
    add_text(slide, x + 0.95, y + 0.20, w - 1.17, 0.18, label, 6.1, MUTED, SANS, True, PP_ALIGN.RIGHT)
    add_text(slide, x + 0.22, y + 0.55, w - 0.44, 0.42, title, 19.5, TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.22, y + 1.03, w - 0.44, 0.23, english, 7.4, accent, SANS, True, fit=True)
    add_text(slide, x + 0.22, y + 1.39, w - 0.44, 0.44, body, 9.0, MUTED, SANS, False, fit=True, line_spacing=1.12)
    add_text(slide, x + 0.22, y + 2.03, w - 0.44, 0.18, f"→  {tags}", 6.5, accent, SANS, True, fit=True)

add_team_card(0.80, GREEN, "02", "TECH / OPC / FDE",
              "CTO · OPC 对接负责人",
              "CTO / Head of FDE Engineering & Delivery",
              "负责行业工作流及从 60 分到 90 分的交付。",
              "OPC 对接 · 行业工作流 · FDE 深度交付")
add_team_card(6.80, GOLD, "03", "BUSINESS / CAPITAL",
              "CFO",
              "Head of Business Development & Capital Partnerships",
              "负责企业客户、战略合作、融资对接和投资人关系。",
              "企业客户 · 战略合作 · 融资与投资人关系")
add_rect(slide, 0.80, 6.68, 11.73, 0.25, PALE_GOLD)
add_text(slide, 1.00, 6.735, 11.33, 0.14,
         "架构定方向 · CTO 做深交付 · CFO 连接客户与资本",
         6.8, TEXT, SANS, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_footer(slide, "AGENT-NATIVE OS · ARCHITECTURE · DELIVERY · CAPITAL")


# 10 — Last 20% / financing
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "融资购买的是最后 20%，甚至最后 2%",
          "我们已验证从 0 到 80 分的架构速度；产品能否真正出彩，取决于专家、真实数据和行业细节。",
          10, "WHY FUNDING")
add_text(slide, 0.80, 1.94, 2.0, 0.20, "产品质量路径", 6.8, MUTED, SANS, True)
add_rect(slide, 0.80, 2.35, 8.95, 0.55, SOFT_GREEN, None)
add_rect(slide, 9.75, 2.35, 2.25, 0.55, PALE_GOLD, None)
add_rect(slide, 12.00, 2.35, 0.53, 0.55, RED, None)
add_text(slide, 0.98, 2.52, 8.55, 0.18, "0 → 80  ·  架构与开发速度已验证", 7.3, GREEN, SANS, True)
add_text(slide, 9.85, 2.52, 2.05, 0.18, "最后 20% · 行业深度", 6.8, TEXT, SANS, True, PP_ALIGN.CENTER, fit=True)
add_text(slide, 12.05, 2.52, 0.43, 0.18, "2%", 6.8, WHITE, SANS, True, PP_ALIGN.CENTER)

funds = [
    ("01", "硬件与资源调度", "补齐算力、显存、存储编排与企业级稳定性。", GREEN),
    ("02", "行业专家网络", "招募懂业务、也能参与产品打磨的专家，建立验收标准。", GOLD),
    ("03", "企业真实场景", "与设计伙伴共创，接入真实流程、工具、修改反馈与数据。", RED),
]
for i, (num, heading, body, accent) in enumerate(funds):
    x = 0.80 + i * 3.95
    add_rect(slide, x, 3.35, 3.67, 2.35, WHITE, LINE)
    add_rule(slide, x, 3.35, 3.67, accent, 0.032)
    add_text(slide, x + 0.20, 3.58, 0.45, 0.18, num, 6.4, accent, SANS, True)
    add_text(slide, x + 0.72, 3.53, 2.72, 0.35, heading, 13.2, TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.20, 4.30, 3.27, 0.80, body, 8.2, MUTED, SANS, False, fit=True, line_spacing=1.13)
    add_text(slide, x + 0.20, 5.35, 3.27, 0.18, "→  决定 90 分交付", 6.3, accent, SANS, True)
add_rect(slide, 0.80, 5.98, 11.75, 0.65, DARK)
add_text(slide, 1.02, 6.15, 11.31, 0.28,
         "决定产品是否出彩的，往往不是前 80%，而是最后 20%，甚至最后 2%。",
         11.0, WHITE, SERIF, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_footer(slide, "资金用途高度聚焦：平台化 · 专家化 · 真实场景化。")


# 11 — Co-creation flywheel
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "企业降本提效，平台获得行业深度",
          "企业用我们的工具低成本部署专属 Agent；我们将授权后的经验与反馈沉淀为可复制能力。",
          11, "CO-CREATION")
steps = [
    ("01", "真实业务", "企业流程\n任务与验收", GREEN),
    ("02", "专家判断", "隐性规则\n行业细节", GOLD),
    ("03", "FDE 共创", "工具 / 数据接入\n记录修改与失败", RED),
    ("04", "能力沉淀", "Skill / 工作流\n评测集 / 模板", BLUE),
    ("05", "规模复制", "更快部署\n更高一次交付", GREEN),
]
for i, (num, heading, body, accent) in enumerate(steps):
    x = 0.80 + i * 2.37
    add_rect(slide, x, 2.10, 2.05, 2.78, WHITE, LINE)
    add_rule(slide, x, 2.10, 2.05, accent, 0.032)
    add_text(slide, x + 0.18, 2.34, 0.42, 0.18, num, 6.4, accent, SANS, True)
    add_text(slide, x + 0.18, 2.78, 1.69, 0.56, heading, 15.0, TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.18, 3.62, 1.69, 0.66, body, 7.7, MUTED, SANS, False, fit=True, line_spacing=1.12)
    if i < 4:
        add_arrow(slide, x + 2.06, 3.20, 0.30, accent, 13)
add_rect(slide, 0.80, 5.20, 11.75, 0.70, PALE_GOLD)
add_text(slide, 1.02, 5.39, 11.31, 0.30,
         "每一次人工修改 → 下一次 Agent 的起点；每一个共创项目 → 下一次规模化的模板。",
         11.0, TEXT, SERIF, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_rect(slide, 2.15, 6.15, 9.05, 0.42, SOFT_GREEN)
add_text(slide, 2.40, 6.25, 8.55, 0.20,
         "企业获得提效  ↔  平台获得经验与数据  ↔  Agent 持续进化",
         7.6, GREEN, SANS, True, PP_ALIGN.CENTER, fit=True)
add_footer(slide, "原则：仅在明确授权、脱敏与合规前提下沉淀通用规则；不复用客户原始机密数据。")


# 12 — Closing
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_header(slide, 12, "THE OPPORTUNITY", dark=True)
add_text(slide, 0.80, 0.90, 2.8, 0.20, "——  长 期 机 会", 7.0, GOLD, SANS, True)
add_text(slide, 0.80, 1.28, 11.20, 0.38,
         "大模型会越来越强，但它不会天然懂每一个行业。",
         18.0, GOLD_PALE, SERIF, True, fit=True)
add_rich_text(
    slide, 0.80, 2.02, 11.10, 2.30,
    [
        ("让 Agent 不再停留在对话框里，\n", WHITE, True),
        ("而是真正进入工作、理解工作，\n", WHITE, True),
        ("并完成工作。", GOLD, True),
    ],
    29.0, SERIF, line_spacing=1.02,
)
add_text(slide, 0.82, 4.73, 11.10, 0.22,
         "MODEL  ·  TOOLS  ·  WORKFLOW  ·  DATA  ·  UI  ·  COMPUTE", 7.4, "C6CBD5", SANS, True)
add_rule(slide, 0.82, 5.17, 11.15, LINE_DARK, 0.01)
add_text(slide, 0.82, 5.46, 10.70, 0.46,
         "把模型、工具、流程、数据、界面和算力，组合成每个行业真正可用的生产系统。",
         12.0, WHITE, SERIF, True, fit=True)
add_rect(slide, 0.82, 6.22, 11.15, 0.42, GOLD)
add_text(slide, 1.08, 6.32, 10.63, 0.20,
         "CAPITAL · INDUSTRY EXPERTS · ENTERPRISE PARTNERS · OPC ECOSYSTEM",
         7.0, DARK, SANS, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True)
add_rule(slide, 0.82, 6.90, 11.68, LINE_DARK, 0.01)
add_text(slide, 0.82, 7.03, 7.0, 0.18,
         "AGENT-NATIVE OS · 4-MINUTE PITCH · PRE-SEED 2026", 6.5, "C6CBD5", SANS, True)
add_text(slide, 10.25, 7.03, 2.25, 0.18,
         "THANK YOU", 6.5, GOLD_PALE, SANS, True, PP_ALIGN.RIGHT)


prs.save(OUTPUT)
print(OUTPUT)
