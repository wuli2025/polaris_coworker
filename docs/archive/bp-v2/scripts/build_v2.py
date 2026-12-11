from copy import deepcopy
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt


ROOT = Path("/mnt/d/polaris/polaris-app/.codex-tmp-bp-v2")
SOURCE = ROOT / "current.pptx"
OUTPUT = ROOT / "Agent原生软件底座_BP_版_v2.pptx"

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
SOFT_GREEN = "E8F0EA"
SOFT_RED = "F4E8E5"
SOFT_BLUE = "E7EDF4"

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
    kind = MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE if radius else MSO_AUTO_SHAPE_TYPE.RECTANGLE
    shp = slide.shapes.add_shape(kind, Inches(x), Inches(y), Inches(w), Inches(h))
    shp.fill.solid()
    shp.fill.fore_color.rgb = rgb(fill)
    if line:
        shp.line.color.rgb = rgb(line)
        shp.line.width = Pt(0.7)
    else:
        shp.line.fill.background()
    return shp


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
    r = p.add_run()
    r.text = text
    r.font.name = font
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = rgb(color)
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
    bold=False,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    margin=0,
    line_spacing=1.0,
):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = Inches(margin)
    tf.vertical_anchor = valign
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    for text, color, run_bold in runs:
        r = p.add_run()
        r.text = text
        r.font.name = font
        r.font.size = Pt(size)
        r.font.bold = run_bold if run_bold is not None else bold
        r.font.color.rgb = rgb(color)
    return box


def add_bullets(slide, x, y, w, h, items, size=9.2, color=MUTED, bullet_color=None, gap=4, font=SANS):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for idx, item in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(gap)
        p.line_spacing = 1.08
        r1 = p.add_run()
        r1.text = "▸ "
        r1.font.name = font
        r1.font.size = Pt(size)
        r1.font.bold = True
        r1.font.color.rgb = rgb(bullet_color or GOLD)
        r2 = p.add_run()
        r2.text = item
        r2.font.name = font
        r2.font.size = Pt(size)
        r2.font.color.rgb = rgb(color)
    return box


def add_header(slide, page, section, dark=False):
    color = GOLD_PALE if dark else MUTED
    add_text(slide, 0.78, 0.24, 2.8, 0.18, "A  G  E  N  T  -  N  A  T  I  V  E", 6.5, color, SANS, True)
    add_text(slide, 5.35, 0.24, 2.6, 0.18, section.upper(), 6.3, color, SANS, False, PP_ALIGN.CENTER)
    add_text(slide, 11.72, 0.24, 0.82, 0.18, f"{page:02d} / 20", 6.3, color, SANS, False, PP_ALIGN.RIGHT)
    add_rule(slide, 0.78, 0.50, 11.76, LINE_DARK if dark else LINE, 0.008)


def add_title(slide, title, subtitle, page, section, dark=False, accent=None):
    add_header(slide, page, section, dark)
    base = WHITE if dark else TEXT
    add_rich_text(slide, 0.78, 0.72, 11.7, 0.54, [(title, accent or base, True)], 25.5, SERIF, True)
    if subtitle:
        add_text(slide, 0.80, 1.33, 11.35, 0.42, subtitle, 8.3, GOLD_PALE if dark else MUTED, SANS, False, fit=True)


def add_footer(slide, text, dark=False, accent=False):
    color = GOLD_PALE if accent else ("C6CBD5" if dark else MUTED)
    add_rule(slide, 0.78, 7.03, 11.76, LINE_DARK if dark else LINE, 0.008)
    add_text(slide, 0.78, 7.10, 11.76, 0.16, text, 6.5, color, SANS, False)


def add_card(slide, x, y, w, h, number, heading, body, dark=False, accent=GOLD, heading_size=14, body_size=8.8):
    fill = DARK_CARD if dark else WHITE
    line = LINE_DARK if dark else LINE
    add_rect(slide, x, y, w, h, fill, line)
    add_rule(slide, x, y, w, accent, 0.025)
    add_text(slide, x + 0.18, y + 0.15, w - 0.36, 0.18, number, 6.3, accent, SANS, True)
    add_text(slide, x + 0.18, y + 0.48, w - 0.36, 0.36, heading, heading_size, WHITE if dark else TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.18, y + 0.98, w - 0.36, h - 1.12, body, body_size, "C6CBD5" if dark else MUTED, SANS, False, fit=True, line_spacing=1.12)


def add_metric_card(slide, x, y, w, h, metric, label, body, dark=False, accent=GOLD):
    fill = DARK_CARD if dark else WHITE
    line = LINE_DARK if dark else LINE
    add_rect(slide, x, y, w, h, fill, line)
    add_rule(slide, x, y, w, accent, 0.025)
    add_text(slide, x + 0.20, y + 0.23, w - 0.4, 0.58, metric, 23.5, accent if dark else (GREEN if accent == GREEN else TEXT), SERIF, True, fit=True)
    add_text(slide, x + 0.20, y + 0.92, w - 0.4, 0.28, label, 8.8, WHITE if dark else TEXT, SANS, True, fit=True)
    add_text(slide, x + 0.20, y + 1.32, w - 0.4, h - 1.48, body, 7.7, "C6CBD5" if dark else MUTED, SANS, False, fit=True, line_spacing=1.12)


def add_step(slide, x, y, w, h, number, heading, body, dark=False, accent=GOLD):
    add_text(slide, x, y, 0.38, 0.22, number, 6.7, accent, SANS, True)
    add_rule(slide, x, y + 0.34, w, accent, 0.018)
    add_text(slide, x, y + 0.52, w, 0.34, heading, 13.5, WHITE if dark else TEXT, SERIF, True, fit=True)
    add_text(slide, x, y + 1.04, w, h - 1.04, body, 8.0, "C6CBD5" if dark else MUTED, SANS, False, fit=True, line_spacing=1.12)


def add_arrow(slide, x, y, w=0.42, color=GOLD):
    size = 10 if w < 0.30 else 17
    add_text(slide, x, y, w, 0.4, "→", size, color, SANS, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)


prs = Presentation(SOURCE)
remove_all_slides(prs)
blank = prs.slide_layouts[0]


# 01 — Cover
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_text(slide, 0.78, 0.36, 4.2, 0.18, "A  G  E  N  T  -  N  A  T  I  V  E    O  S", 6.6, GOLD_PALE, SANS, True)
add_text(slide, 10.34, 0.36, 2.18, 0.18, "PRE-SEED  ·  2026", 6.6, GOLD_PALE, SANS, True, PP_ALIGN.RIGHT)
add_rich_text(
    slide, 0.80, 1.50, 8.9, 2.55,
    [("不是给旧软件\n加一个 Agent。\n", WHITE, True), ("是让软件从第一天\n就为 Agent 而生。", GOLD, True)],
    30.5, SERIF, True, line_spacing=1.02,
)
add_text(slide, 0.82, 4.75, 9.8, 0.36, "Agent 原生软件底座 · 垂直工作流工厂 · FDE / OPC 增长引擎", 9.0, "C6CBD5", SANS)
add_rule(slide, 0.82, 6.62, 11.68, LINE_DARK, 0.01)
add_text(slide, 0.82, 6.78, 6.5, 0.22, "投资人与战略合作伙伴简报", 7.1, "C6CBD5", SANS)
add_text(slide, 10.78, 6.78, 1.72, 0.22, "CONFIDENTIAL", 6.5, GOLD_PALE, SANS, True, PP_ALIGN.RIGHT)


# 02 — Executive summary
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "执行摘要", "通用 Agent 正在普及；真正能在少量人工介入下，把行业任务一次做到 90 分的系统仍然稀缺。", 2, "EXECUTIVE SUMMARY")
add_text(slide, 0.80, 1.72, 1.35, 0.18, "—  核心判断", 6.7, GREEN, SANS, True)
add_rich_text(slide, 0.80, 1.94, 11.3, 0.54, [("我们已验证前 60 分的架构速度；本轮融资购买最后 30 分：", TEXT, True), ("专家、数据与真实业务场景。", GOLD, True)], 18.2, SERIF, True)
metrics = [
    ("6", "层 Agent 原生能力", "执行、修改、记忆、垂直编排、资产视图、资源调度。", GREEN),
    ("4–5", "个垂类 Agent 已验证", "影视、内容增长、前端、PPT、ERP / 电商 / 游戏等方向。", GOLD),
    ("1–2 周", "上线一个 MVP", "通用 Agent + 分仓工具 + Skill，2–3 天搭完工作链路。", RED),
    ("60 → 90", "本轮融资的任务", "引入行业专家、FDE 设计伙伴和 OPC 标杆，把判断沉淀成产品。", BLUE),
]
for i, data in enumerate(metrics):
    add_metric_card(slide, 0.80 + i * 3.00, 2.78, 2.78, 2.75, *data[:3], False, data[3])
add_rect(slide, 0.80, 5.82, 11.76, 0.78, DARK)
add_text(slide, 1.05, 6.02, 11.25, 0.34, "一句话：把专家判断、企业流程和真实反馈，沉淀成可复制的 Agent 原生软件。", 13.2, WHITE, SERIF, True, fit=True)
add_footer(slide, "本轮希望获得：资本 · 行业专家 · 企业设计伙伴 · OPC / API 生态资源")


# 03 — Market and timing
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "市场与时机", "模型能力、企业 Agent 化与 Token / 推理负载同时增长，软件执行层正在成为新的价值捕获点。", 3, "MARKET & TIMING")
add_text(slide, 0.80, 1.72, 1.35, 0.18, "—  核心判断", 6.7, GREEN, SANS, True)
add_rich_text(slide, 0.80, 1.94, 11.3, 0.58, [("三个趋势正在汇流，", TEXT, True), ("同一批复杂工作仍没人完整接住。", GOLD, True)], 19.0, SERIF, True)
market = [
    ("$630B+", "全球 AI 支出 · 2028", "IDC：全球 AI 支出将从 2024 年约 $235B 墧长至 2028 年超过 $630B。", GREEN),
    (">1B", "活跃 AI Agent · 2029", "IDC：活跃部署 Agent 数较 2025 年增长约 40 倍。", GOLD),
    ("$68B+", "年度 Token 交付成本 · 2029", "217B 次日均行动与 3.7T Token / Calls，使资源调度成为产品能力。", RED),
]
for i, data in enumerate(market):
    add_metric_card(slide, 0.80 + i * 4.00, 2.86, 3.72, 2.66, *data[:3], False, data[3])
add_rect(slide, 0.80, 5.85, 11.76, 0.76, DARK)
add_text(slide, 1.02, 6.04, 11.30, 0.36, "机会不在再造一个聊天框，而在模型与业务之间，成为能完成复杂项目的软件执行层。", 13.0, WHITE, SERIF, True, fit=True)
add_footer(slide, "来源：IDC Worldwide AI & GenAI Spending Guide（2024）；IDC Agent Adoption（2025/2026）")


# 04 — Pain points
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "行业痛点", "今天的系统能快速生成初稿，却难以把行业判断、项目状态和资源真正闭环。", 4, "PAIN POINTS")
add_text(slide, 0.80, 1.72, 1.35, 0.18, "—  真正昂贵的部分", 6.7, RED, SANS, True)
add_rich_text(slide, 0.80, 1.94, 11.3, 0.58, [("大家都能生成 60 分。", TEXT, True), ("最后 30 分仍靠大量人工返工。", GOLD, True)], 19.5, SERIF, True)
pains = [
    ("01", "软件非 Agent 原生", "旧软件以点击为中心。AI 生成后，人的精修无法自动回流，只能截图、重述、再生成。", GREEN),
    ("02", "长项目状态会断", "记忆、版本、资产与决策散落在对话和文档里；项目越重，返工与上下文丢失越严重。", GOLD),
    ("03", "通用工作台做不深", "一套 UI 兼容所有场景，只能覆盖最大公约数；细分工具、验收标准与隐性规则缺失。", RED),
    ("04", "数据与资源不回流", "企业数据、专家判断、Token、算力、存储彼此割裂，无法沉淀成下一次交付的能力。", BLUE),
]
for i, data in enumerate(pains):
    add_card(slide, 0.80 + i * 3.00, 2.85, 2.78, 2.82, *data[:3], False, data[3], 14.0, 8.6)
add_rect(slide, 0.80, 5.93, 11.76, 0.68, "F2E7C4")
add_text(slide, 1.02, 6.11, 11.30, 0.28, "真正缺失的不是又一个 Agent，而是把人的行业判断写回软件的机制。", 12.3, TEXT, SERIF, True, fit=True)
add_footer(slide, "需求 → 生成 → 人工修改 → 截图返工，是今天复杂项目最普遍的断裂链路。")


# 05 — Paradigm shift
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "范式之变", "旧范式做大而全；新范式用共享底座，把每个行业最后 20% 做透。", 5, "PARADIGM SHIFT")
add_rich_text(slide, 0.80, 1.57, 11.3, 0.54, [("从“通用生成”，走向", TEXT, True), ("“行业结果”。", GOLD, True)], 19.0, SERIF, True)
cols = [(0.80, 1.02, "旧范式 · 通用 Agent", MUTED), (6.08, 6.46, "新范式 · Agent 原生垂直软件", GREEN)]
for x, w, label, color in cols:
    add_text(slide, x, 2.15, w, 0.28, label, 8.0, color, SANS, True)
    add_rule(slide, x, 2.50, w, color, 0.02)
rows = [
    ("01", "入口", "一个聊天框兼容所有场景", "行业专属工作台与资产视图"),
    ("02", "执行", "依赖插件 / MCP，状态彼此隔离", "Agent 直接读写软件内部状态"),
    ("03", "记忆", "依赖窗口、截图与人工转发", "项目级持久记忆、版本与评审"),
    ("04", "质量", "快速做到 60 分，靠人反复补洞", "专家标准持续固化，逼近 90 分"),
    ("05", "资源", "软件、Token、算力、存储分离", "任务与资源按业务结果统一调度"),
]
for i, (num, key, old, new) in enumerate(rows):
    y = 2.75 + i * 0.73
    add_text(slide, 0.80, y, 0.30, 0.20, num, 6.0, GOLD, SANS, True)
    add_text(slide, 1.16, y, 0.65, 0.23, key, 8.6, TEXT, SANS, True)
    add_text(slide, 1.96, y, 3.78, 0.28, old, 8.2, MUTED, SANS, False, fit=True)
    add_text(slide, 6.08, y, 5.78, 0.28, new, 8.2, TEXT, SANS, True, fit=True)
    add_rule(slide, 0.80, y + 0.46, 11.76, LINE, 0.008)
add_footer(slide, "60 → 90 不是等下一代模型，而是把业务判断、专用工具与验收标准产品化。")


# 06 — 60 to 90 flywheel
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_title(slide, "60 → 90 分的方法", "让行业专家只提供思路、判断和验收标准；Agent 完成大部分执行，并把每一次修改变成下一次能力。", 6, "EXPERT FLYWHEEL", True)
add_rich_text(slide, 0.80, 1.67, 11.4, 0.66, [("少量人工介入，", WHITE, True), ("持续提升一次性交付质量。", GOLD, True)], 21.0, SERIF, True)
steps = [
    ("01", "专家输入", "业务流程\n隐性规则\n验收标准", GREEN),
    ("02", "FDE 共创", "部署到真实任务\n接入工具与数据", GOLD),
    ("03", "观察修订", "记录修改、失败\n评审与例外", RED),
    ("04", "提炼能力", "Skill · 工具\n评测集 · 工作流", BLUE),
    ("05", "规模复制", "标准产品\nAPI / OPC / 订阅", GOLD),
]
for i, (num, head, body, color) in enumerate(steps):
    x = 0.82 + i * 2.38
    add_rect(slide, x, 2.80, 2.02, 2.70, DARK_CARD, LINE_DARK)
    add_rule(slide, x, 2.80, 2.02, color, 0.035)
    add_text(slide, x + 0.18, 3.02, 0.42, 0.18, num, 6.3, color, SANS, True)
    add_text(slide, x + 0.18, 3.45, 1.66, 0.36, head, 14.2, WHITE, SERIF, True, fit=True)
    add_text(slide, x + 0.18, 4.12, 1.66, 0.90, body, 8.4, "C6CBD5", SANS, False, fit=True, line_spacing=1.25)
    if i < 4:
        add_arrow(slide, x + 2.02, 3.86, 0.35, GOLD_PALE)
add_rect(slide, 0.82, 5.80, 11.70, 0.75, GOLD)
add_text(slide, 1.05, 5.99, 11.25, 0.34, "每一次人工判断 → 下一次 Agent 的起点；每一个共创项目 → 下一次规模化的模板。", 12.5, DARK, SERIF, True, fit=True)
add_footer(slide, "专家经验 × 真实任务 × 结构化反馈 = 从 60 分到 90 分的可复制路径", True, True)


# 07 — Product definition
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_title(slide, "产品定义", "我们不是多做几个 Agent，而是把行业经验变成可部署、可订阅、可持续进化的软件。", 7, "PRODUCT", True)
add_rich_text(slide, 0.80, 1.64, 11.2, 0.72, [("一座垂直 Agent 工厂：", WHITE, True), ("共享底座，专属面板。", GOLD, True)], 20.8, SERIF, True)
products = [
    ("01", "共享底座", "执行 · 记忆 · 资产\n权限 · 资源调度", GREEN),
    ("02", "专属面板", "为场景配置正确的\n视图、状态与操作", GOLD),
    ("03", "Skill / 工具", "把专家判断拆成\n可执行、可评估步骤", RED),
    ("04", "FDE 部署", "2–3 天搭链路\n1–2 周上线 MVP", BLUE),
    ("05", "数据复利", "修改与评审回流\n下一次更快、更准", GOLD),
]
for i, item in enumerate(products):
    x = 0.82 + i * 2.38
    add_card(slide, x, 2.80, 2.02, 2.72, *item[:3], True, item[3], 13.0, 8.1)
add_rect(slide, 0.82, 5.83, 11.70, 0.75, GOLD)
add_text(slide, 1.05, 6.02, 11.25, 0.34, "底座不是终点；底座的价值，是让每一次行业共创都变成下一次规模化的起点。", 12.1, DARK, SERIF, True, fit=True)
add_footer(slide, "AGENT-NATIVE OS · VERTICAL WORKFLOW FACTORY · FDE / OPC READY", True, True)


# 08 — Architecture
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "产品架构", "六层能力共同把复杂项目从需求跑到交付，并把人工修改、资产与资源统一纳入系统。", 8, "ARCHITECTURE")
add_rich_text(slide, 0.80, 1.64, 11.2, 0.52, [("任何一层缺失，最终都会退化成", TEXT, True), ("“生成一个文件”。", GOLD, True)], 18.3, SERIF, True)
caps = [
    ("01", "原生执行", "直接读写软件内部状态\n不依赖界面截图返工", GREEN),
    ("02", "双向修改", "人工微调自动回流\n形成生成—修改闭环", GOLD),
    ("03", "持久记忆", "版本、决策与资产\n跨月保留、多人共享", RED),
    ("04", "垂直编排", "行业流程开箱即用\n工具按任务自动调用", BLUE),
    ("05", "资产可视", "专属视图看清全链路\n按需加载、减少噪音", GREEN),
    ("06", "资源调度", "Token、推理、存储\n配额与队列统一管理", GOLD),
]
for i, item in enumerate(caps):
    row, col = divmod(i, 3)
    add_card(slide, 0.80 + col * 4.00, 2.48 + row * 1.72, 3.72, 1.48, *item[:3], False, item[3], 13.5, 8.1)
add_footer(slide, "目标：交付的是一个持续运营的项目系统，而不是一次性的 AI 产物。")


# 09 — Business engine
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_title(slide, "商业引擎", "同一套底座形成四条收入流；每条收入流都带回新的数据、工具或行业判断。", 9, "BUSINESS ENGINE", True)
add_rich_text(slide, 0.80, 1.65, 11.2, 0.54, [("一个底座，", WHITE, True), ("四条收入流彼此喂养。", GOLD, True)], 20.0, SERIF, True)
streams = [
    ("01 · B2C", "Token 订阅", "个人创作者与专业用户\n月度订阅 + 超额用量\n回流：高频使用数据", GREEN),
    ("02 · B2B", "企业订阅 + FDE", "专属面板、私有工具、数据接入\n年费 + 实施 / 共创\n回流：高价值业务场景", GOLD),
    ("03 · OPC", "API / Token 生态", "一人公司或小团队构建垂类应用\n调用额度 + 收入分成\n回流：工具、反馈与标杆案例", RED),
    ("04 · B2B2M", "模型 / 云合作", "工作流评测、工具调用与流程经验\n数据合作 + 联合方案\n回流：底层能力优化", BLUE),
]
for i, item in enumerate(streams):
    add_card(slide, 0.80 + i * 3.00, 2.57, 2.78, 3.12, *item[:3], True, item[3], 13.5, 8.0)
add_rect(slide, 0.80, 5.96, 11.76, 0.62, GOLD)
add_text(slide, 1.04, 6.12, 11.28, 0.28, "FDE 提供深度 · B2C 提供规模 · OPC 提供分发 · 模型合作提供底层杠杆", 11.8, DARK, SERIF, True, fit=True)
add_footer(slide, "OPC = One Person Company / 一人公司；底座通过 API 与 Token 计费天然适配。", True, True)


# 10 — Competitive landscape
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "竞争格局", "玩家很多，但“垂直深度 × 全链路完成度”仍有空位。", 10, "COMPETITION")
add_rich_text(slide, 0.80, 1.62, 11.2, 0.54, [("不与大厂争通用入口；", TEXT, True), ("专门承接他们不愿做、做不快的深活。", GOLD, True)], 18.6, SERIF, True)
# chart frame
add_rule(slide, 1.35, 5.95, 7.25, TEXT, 0.018)
add_rule(slide, 1.35, 2.45, 0.018, TEXT, 3.50)
add_text(slide, 1.02, 2.32, 1.25, 0.22, "全链路完成度 ↑", 7.3, MUTED, SANS, True)
add_text(slide, 7.30, 6.10, 1.35, 0.22, "垂直深度 →", 7.3, MUTED, SANS, True, PP_ALIGN.RIGHT)
add_rule(slide, 4.98, 2.55, 0.012, LINE, 3.30)
add_rule(slide, 1.48, 4.22, 6.98, LINE, 0.012)
points = [
    (2.05, 4.82, 1.72, 0.68, "旧软件 + 插件", "旧状态，连接为主", SOFT_RED, RED),
    (2.08, 2.90, 2.05, 0.76, "通用 Agent 工作台", "如 WorkBuddy：广覆盖", SOFT_BLUE, BLUE),
    (5.62, 4.72, 1.92, 0.76, "单点垂直 AI", "深，但只完成一段", SOFT_GREEN, GREEN),
    (5.48, 2.72, 2.42, 0.92, "AGENT-NATIVE OS", "底座通用 · 工作流垂直", DARK, GOLD),
]
for x, y, w, h, head, body, fill, accent in points:
    add_rect(slide, x, y, w, h, fill, accent)
    add_text(slide, x + 0.12, y + 0.12, w - 0.24, 0.22, head, 8.3, WHITE if fill == DARK else TEXT, SANS, True, fit=True)
    add_text(slide, x + 0.12, y + 0.40, w - 0.24, 0.18, body, 6.4, GOLD_PALE if fill == DARK else MUTED, SANS, False, fit=True)
add_rect(slide, 9.02, 2.46, 3.48, 3.48, DARK)
add_text(slide, 9.30, 2.74, 2.92, 0.18, "我们的差异化", 6.8, GOLD, SANS, True)
add_text(slide, 9.30, 3.16, 2.92, 0.70, "底座通用，\n工作流垂直。", 19.0, WHITE, SERIF, True, fit=True)
add_bullets(slide, 9.30, 4.08, 2.92, 1.42, ["直接读写状态，不只调用外部插件", "专家把最后 20% 固化成 Skill", "FDE、OPC 与订阅共同放大"], 7.8, "C6CBD5", GOLD, 5)
add_footer(slide, "竞品示例仅用于类别说明；WorkBuddy 产品能力与定价来源于腾讯云 / WorkBuddy 官方页面。")


# 11 — SWOT
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "SWOT 分析", "诚实说明哪里能赢、哪里需要融资补齐，以及必须提前管理的外部风险。", 11, "SWOT")
add_rich_text(slide, 0.80, 1.62, 11.2, 0.52, [("优势在速度与架构；", TEXT, True), ("劣势在最后 20% 的行业深度。", GOLD, True)], 18.5, SERIF, True)
quadrants = [
    (0.80, 2.42, 5.68, 1.75, "优势 · Strengths", "内部 · 有利", GREEN, SOFT_GREEN, ["2–3 天搭链路、1–2 周上线 MVP", "一人全栈 + Agent，沟通损耗低、迭代快", "共享底座与多类垂直面板已验证"]),
    (6.72, 2.42, 5.84, 1.75, "劣势 · Weaknesses", "内部 · 可补齐", RED, SOFT_RED, ["行业经验、专用工具与验收数据仍不足", "关键人依赖高；企业交付与 SLA 尚未规模化", "安全治理与资源调度仍需产品化加固"]),
    (0.80, 4.43, 5.68, 1.75, "机会 · Opportunities", "外部 · 顺风", BLUE, SOFT_BLUE, ["企业从通用 Agent 转向真实业务结果", "专家希望把个人经验产品化；FDE 双向受益", "OPC / 小团队需要 API 原生、低成本底座"]),
    (6.72, 4.43, 5.84, 1.75, "威胁 · Threats", "外部 · 须警觉", GOLD, "F4EEDB", ["大厂下探垂直场景，模型升级商品化前 60%", "数据授权、合规与客户安全要求提高", "Token 成本、供应商依赖与价格竞争波动"]),
]
for x, y, w, h, head, sub, accent, fill, bullets in quadrants:
    add_rect(slide, x, y, w, h, fill, LINE)
    add_rule(slide, x, y, 0.04, accent, h)
    add_text(slide, x + 0.22, y + 0.16, w - 1.55, 0.30, head, 12.8, TEXT, SERIF, True, fit=True)
    add_text(slide, x + w - 1.34, y + 0.21, 1.10, 0.18, sub, 6.2, accent, SANS, True, PP_ALIGN.RIGHT)
    add_bullets(slide, x + 0.22, y + 0.62, w - 0.44, h - 0.72, bullets, 7.6, MUTED, accent, 3)
add_footer(slide, "融资的核心不是扩大团队规模，而是定向补齐：行业专家、数据 / 评测、企业交付与平台治理。")


# 12 — Execution engine
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "团队与执行引擎", "当前用创始人全栈产品 / 架构能力配合 Agent 编程，已经验证高速度；下一阶段需要专家网络补深度。", 12, "TEAM & EXECUTION")
add_rich_text(slide, 0.80, 1.63, 11.2, 0.54, [("速度已经被验证；", TEXT, True), ("融资后的组织围绕 90 分交付搭建。", GOLD, True)], 18.6, SERIF, True)
proof = [
    ("7", "两个月内项目", "覆盖 Agent 化与垂直工作流方向。", GREEN),
    ("4–5", "垂类 Agent", "已完成或验证相近形态。", GOLD),
    ("2–3 天", "工作链路", "Agent + 功能 + Skill + 前端。", RED),
    ("1–2 周", "MVP 上线", "从需求到可用产品的标准周期。", BLUE),
]
for i, data in enumerate(proof):
    add_metric_card(slide, 0.80 + i * 3.00, 2.50, 2.78, 2.18, *data[:3], False, data[3])
add_text(slide, 0.82, 4.98, 2.2, 0.18, "当前已验证的垂直面板", 6.8, GREEN, SANS, True)
tags = ["AIGC 影视", "内容增长 / SEO", "前端 / Figma", "PPT", "ERP / 跨境电商", "游戏创作"]
for i, tag in enumerate(tags):
    x = 0.82 + i * 1.96
    add_rect(slide, x, 5.34, 1.76, 0.66, WHITE if i != 5 else DARK, LINE)
    add_text(slide, x + 0.10, 5.52, 1.56, 0.24, tag, 8.0, WHITE if i == 5 else TEXT, SANS, True, PP_ALIGN.CENTER, fit=True)
add_rect(slide, 0.82, 6.20, 11.70, 0.46, "F2E7C4")
add_text(slide, 1.03, 6.31, 11.25, 0.20, "融资不购买前 60 分的开发速度，而是购买最后 30 分的专家判断、真实数据与精细化。", 10.7, TEXT, SERIF, True, fit=True)
add_footer(slide, "下一阶段组织：平台 / 架构控制中枢 + 行业专家网络 + FDE 交付 + 企业治理与客户成功。")


# 13 — Roadmap
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "12 个月路线图", "先把 3 个垂直场景做成 90 分标杆，再把专家经验、工具与数据复制到更多行业。", 13, "ROADMAP")
add_rich_text(slide, 0.80, 1.63, 11.2, 0.54, [("先验证 90 分，", TEXT, True), ("再放大。", GOLD, True)], 19.6, SERIF, True)
road = [
    ("阶段 01", "第 0–2 月", "定义 90 分", ["确定 3 个优先场景", "招募专家与设计伙伴", "建立验收标准 / 评测集"], GREEN),
    ("阶段 02", "第 3–5 月", "跑通 FDE", ["部署首批真实业务", "接入数据与专用工具", "记录人工修改 / 失败"], GOLD),
    ("阶段 03", "第 6–9 月", "沉淀产品", ["固化 Skill / 工作流", "完成权限与资源治理", "开放 OPC API Beta"], RED),
    ("阶段 04", "第 10–12 月", "复制增长", ["发布 3 个垂直产品", "验证企业续费", "OPC 标杆与 Token 规模化"], BLUE),
]
for i, (stage, period, head, bullets, accent) in enumerate(road):
    x = 0.80 + i * 3.00
    add_rect(slide, x, 2.45, 2.78, 3.63, WHITE if i < 3 else DARK, LINE)
    add_rule(slide, x, 2.45, 2.78, accent, 0.035)
    add_text(slide, x + 0.18, 2.68, 1.20, 0.18, stage, 6.4, accent, SANS, True)
    add_text(slide, x + 1.42, 2.68, 1.18, 0.18, period, 6.4, GOLD_PALE if i == 3 else MUTED, SANS, True, PP_ALIGN.RIGHT)
    add_text(slide, x + 0.18, 3.16, 2.42, 0.42, head, 16.0, WHITE if i == 3 else TEXT, SERIF, True, fit=True)
    add_bullets(slide, x + 0.18, 3.92, 2.42, 1.66, bullets, 8.0, "C6CBD5" if i == 3 else MUTED, accent, 7)
add_rect(slide, 0.80, 6.30, 11.76, 0.38, "F2E7C4")
add_text(slide, 1.00, 6.38, 11.36, 0.18, "建议里程碑：3 个 90 分垂直产品 · 20 家设计伙伴 · 10 家年度订阅 · 20 个 OPC 标杆应用", 8.8, TEXT, SANS, True, PP_ALIGN.CENTER, fit=True)
add_footer(slide, "上述为本轮融资对应的 12 个月建议里程碑，可按融资规模与优先行业进一步拆解。")


# 14 — Focused scenarios
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "场景策略", "不是同时把所有赛道做深；先选择高频、长链路、人工修改密集的场景建立标杆。", 14, "SCENARIO FOCUS")
add_rich_text(slide, 0.80, 1.63, 11.2, 0.56, [("先做透 3 个场景，", TEXT, True), ("再复制到底座和更多行业。", GOLD, True)], 18.6, SERIF, True)
focus = [
    ("01", "AIGC 影视创作", "剧本 · 人设 · 分镜 · 生图 · 版本\n长周期、重资产、人工审美修改密集", GREEN),
    ("02", "内容增长 / 自媒体", "研究 · SEO · PPT · 多平台分发\n高频使用，适合订阅与模板复利", GOLD),
    ("03", "前端 / 工程交付", "Figma · 代码 · 测试 · 部署\n工具链长、可量化验收、FDE 价值高", RED),
]
for i, item in enumerate(focus):
    add_card(slide, 0.80 + i * 4.00, 2.52, 3.72, 2.62, *item[:3], False, item[3], 16.0, 8.7)
add_text(slide, 0.82, 5.44, 2.16, 0.18, "已验证 / 候选场景池", 6.8, BLUE, SANS, True)
pool = ["PPT", "ERP", "跨境电商", "营销管理", "设计项目", "游戏创作"]
for i, tag in enumerate(pool):
    x = 0.82 + i * 1.96
    add_rect(slide, x, 5.77, 1.76, 0.64, DARK if i == 5 else WHITE, LINE)
    add_text(slide, x + 0.10, 5.95, 1.56, 0.22, tag, 8.2, WHITE if i == 5 else TEXT, SANS, True, PP_ALIGN.CENTER)
add_footer(slide, "选择标准：结果价值高 · 工作链路长 · 专家判断密集 · 可形成订阅 / FDE / API 收入。")


# 15 — FDE partner model
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "FDE 设计伙伴", "FDE 不是低价定制，而是用真实部署换取行业深度；企业与平台共同得到更好的生产工具。", 15, "FDE DESIGN PARTNERS")
add_rich_text(slide, 0.80, 1.62, 11.2, 0.58, [("一次部署，", TEXT, True), ("同时完成企业提效与产品进化。", GOLD, True)], 18.8, SERIF, True)
boxes = [
    (0.80, "企业提供", ["真实业务流程与验收标准", "行业专家的结构化反馈", "在授权范围内的数据 / 案例"], GREEN),
    (4.52, "我们交付", ["成本价共创或标准高价 FDE", "专属面板、工具 / 数据接入", "快速迭代、权限与资源治理"], GOLD),
    (8.24, "平台沉淀", ["可复用 Skill / 工作流模板", "专用工具与评测集", "下一行业更快、更准的底座"], RED),
]
for x, head, bullets, accent in boxes:
    add_rect(slide, x, 2.47, 3.44, 2.30, WHITE, LINE)
    add_rule(slide, x, 2.47, 3.44, accent, 0.035)
    add_text(slide, x + 0.20, 2.77, 3.04, 0.36, head, 14.8, TEXT, SERIF, True)
    add_bullets(slide, x + 0.20, 3.37, 3.04, 1.04, bullets, 8.0, MUTED, accent, 5)
add_arrow(slide, 4.12, 3.35, 0.34, GOLD)
add_arrow(slide, 7.84, 3.35, 0.34, GOLD)
add_rect(slide, 0.80, 5.04, 5.68, 1.22, SOFT_GREEN, LINE)
add_text(slide, 1.02, 5.24, 2.15, 0.24, "共创设计伙伴", 10.8, GREEN, SANS, True)
add_text(slide, 1.02, 5.60, 5.10, 0.38, "成本价部署 ↔ 专家时间、真实反馈、授权后的通用规则与案例权益", 8.3, TEXT, SANS, False, fit=True)
add_rect(slide, 6.72, 5.04, 5.84, 1.22, SOFT_BLUE, LINE)
add_text(slide, 6.94, 5.24, 2.15, 0.24, "标准企业客户", 10.8, BLUE, SANS, True)
add_text(slide, 6.94, 5.60, 5.24, 0.38, "更高价格 ↔ 专属交付；客户原始机密数据不外用，通用能力仅按授权沉淀", 8.3, TEXT, SANS, False, fit=True)
add_footer(slide, "原则：仅在明确授权、脱敏与合规前提下沉淀通用规则 / 评测；不复用客户原始机密数据。")


# 16 — OPC ecosystem
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_title(slide, "OPC 生态", "底座天然适合 One Person Company：一个人或小团队配合 Agent，把一个细分行业做到很深。", 16, "OPC ECOSYSTEM", True)
add_rich_text(slide, 0.80, 1.63, 11.2, 0.58, [("一个人 + Agent，", WHITE, True), ("做出一个细分行业的标杆软件。", GOLD, True)], 19.5, SERIF, True)
opcs = [
    ("01", "招募 OPC", "行业想法\n客户资源\n快速试错", GREEN),
    ("02", "提供底座", "API · SDK\nToken 额度\n工作流模板", GOLD),
    ("03", "跑出结果", "真实使用\n反馈 / 工具\n标杆案例", RED),
    ("04", "共同复利", "持续售卖 Token\n收入分成\n能力内化", BLUE),
]
for i, item in enumerate(opcs):
    x = 0.82 + i * 3.00
    add_card(slide, x, 2.62, 2.78, 2.82, *item[:3], True, item[3], 14.2, 8.4)
    if i < 3:
        add_arrow(slide, x + 2.78, 3.70, 0.22, GOLD_PALE)
add_rect(slide, 0.82, 5.74, 11.70, 0.79, GOLD)
add_text(slide, 1.04, 5.92, 11.25, 0.38, "平台获得 Token / API 收入与高频反馈；OPC 获得低成本产品底座、工具和分发案例。", 12.2, DARK, SERIF, True, fit=True)
add_footer(slide, "成功 OPC 的工具可在双方授权和收益分成下，内化为平台 Skill / Integration。", True, True)


# 17 — Pricing and ARR
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "定价与 ARR 模型", "按使用深度收费；FDE 提供行业深度，订阅与 Token / API 用量负责规模化。", 17, "PRICING & ARR")
add_rich_text(slide, 0.80, 1.62, 11.2, 0.54, [("同一套底座，", TEXT, True), ("个人、企业与 OPC 分层付费。", GOLD, True)], 18.5, SERIF, True)
prices = [
    ("个人版", "¥99 / 月", "轻量使用\n基础 Token 池", GREEN),
    ("创作者版", "¥299 / 月", "高频专业用户\n高级垂直面板", GOLD),
    ("工作室版", "¥999 / 月", "团队项目与额度\n优先任务队列", RED),
    ("企业版", "¥20–80 万 / 年", "订阅 + FDE\n私有工具 / 数据接入", BLUE),
]
for i, (head, price, body, accent) in enumerate(prices):
    x = 0.80 + i * 2.40
    add_rect(slide, x, 2.44, 2.18, 2.06, WHITE if i < 3 else DARK, LINE)
    add_rule(slide, x, 2.44, 2.18, accent, 0.03)
    add_text(slide, x + 0.16, 2.67, 1.86, 0.24, head, 8.6, WHITE if i == 3 else TEXT, SANS, True)
    add_text(slide, x + 0.16, 3.08, 1.86, 0.42, price, 15.0, GOLD if i == 3 else TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.16, 3.66, 1.86, 0.54, body, 7.4, "C6CBD5" if i == 3 else MUTED, SANS, False, fit=True)
add_rect(slide, 10.62, 2.44, 1.94, 2.06, "F2E7C4", LINE)
add_text(slide, 10.78, 2.67, 1.62, 0.24, "OPC / API", 8.6, TEXT, SANS, True)
add_text(slide, 10.78, 3.08, 1.62, 0.42, "按 Token / 调用", 12.2, GREEN, SERIF, True, fit=True)
add_text(slide, 10.78, 3.66, 1.62, 0.54, "开发额度\n超额用量 / 分成", 7.4, MUTED, SANS, False, fit=True)
add_text(slide, 0.82, 4.79, 1.35, 0.20, "可审计 ARR 情景", 6.8, GREEN, SANS, True)
arr = [
    ("第 1 年", "¥6.6M", "1,500 个人 × ¥199/月\n10 家企业 × ¥300k/年", GREEN),
    ("第 3 年", "¥66.4M", "15,000 个人 × ¥219/月\n60 家企业 × ¥450k/年", GOLD),
    ("第 5 年", "¥233.4M", "50,000 个人 × ¥239/月\n150 家企业 × ¥600k/年", RED),
]
for i, (year, val, body, accent) in enumerate(arr):
    x = 0.82 + i * 3.92
    add_rect(slide, x, 5.12, 3.68, 1.16, DARK if i == 2 else WHITE, LINE)
    add_text(slide, x + 0.18, 5.30, 0.78, 0.18, year, 6.5, accent, SANS, True)
    add_text(slide, x + 0.98, 5.24, 1.22, 0.34, val, 14.5, GOLD if i == 2 else TEXT, SERIF, True)
    add_text(slide, x + 2.12, 5.28, 1.35, 0.55, body, 6.5, "C6CBD5" if i == 2 else MUTED, SANS, False, fit=True)
add_footer(slide, "ARR 仅计算可续费订阅；一次性 FDE 实施费、OPC Token / API 与模型合作均未计入。")


# 18 — GTM
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "进入市场", "先用专家和 FDE 做成 90 分，再让 OPC 标杆、Token 订阅与行业口碑放大。", 18, "GO-TO-MARKET")
add_rich_text(slide, 0.80, 1.63, 11.2, 0.54, [("四步增长，", TEXT, True), ("每一步都为下一步提供证据。", GOLD, True)], 18.8, SERIF, True)
gtm = [
    ("阶段 01", "设计伙伴", "锁定 3 个重型场景\n招募首批企业共创\n按结果定义验收", GREEN),
    ("阶段 02", "专家工作室", "行业专家 + Web / AI\n磨最后 20%\n沉淀 Skill / 评测", GOLD),
    ("阶段 03", "OPC 标杆", "API / Token 扶持\n跑出细分行业案例\n工具与反馈回流", RED),
    ("阶段 04", "订阅规模化", "企业续费 + 个人订阅\nToken 增购\n模板与转介绍复利", BLUE),
]
for i, item in enumerate(gtm):
    add_card(slide, 0.80 + i * 3.00, 2.53, 2.78, 3.02, *item[:3], False, item[3], 14.0, 8.2)
    if i < 3:
        add_arrow(slide, 3.59 + i * 3.00, 3.75, 0.18, GOLD)
add_rect(slide, 0.80, 5.85, 11.76, 0.72, "F2E7C4")
add_text(slide, 1.02, 6.03, 11.30, 0.32, "共创不是外包：企业预算购买的是提效；我们获得的是行业标准、数据反馈与可复制产品。", 11.7, TEXT, SERIF, True, fit=True)
add_footer(slide, "获客顺序：企业设计伙伴 → 专家网络 → OPC 标杆 → 个人与企业订阅规模化。")


# 19 — Use of funds
slide = prs.slides.add_slide(blank)
set_bg(slide, LIGHT)
add_title(slide, "融资用途", "资金集中购买决定 90 分的关键资源，而不是简单堆人。", 19, "USE OF FUNDS")
add_rich_text(slide, 0.80, 1.61, 11.2, 0.58, [("本轮融资要完成的事：", TEXT, True), ("专家化、数据化、平台化与生态化。", GOLD, True)], 18.6, SERIF, True)
funds = [
    ("30%", "底座 / API / 资源调度", "稳定性、Token / 推理 / 存储编排\n企业级 API、权限与可观测性", GREEN),
    ("30%", "行业专家网络", "招募懂业务、能参与产品打磨的专家\n建立验收标准与行业评测", GOLD),
    ("20%", "FDE 与真实数据", "补贴设计伙伴共创部署\n接入场景、工具、反馈与案例", RED),
    ("15%", "OPC 生态资源", "Token credits、SDK / 文档、标杆计划\n联合分发与工具内化", BLUE),
    ("5%", "企业治理", "数据安全、审计、合同与客户成功\n确保可续费交付", GOLD),
]
for i, (pct, head, body, accent) in enumerate(funds):
    x = 0.80 + i * 2.40
    add_rect(slide, x, 2.55, 2.18, 3.00, WHITE if i < 4 else DARK, LINE)
    add_rule(slide, x, 2.55, 2.18, accent, 0.035)
    add_text(slide, x + 0.16, 2.82, 1.86, 0.52, pct, 22.0, accent, SERIF, True, fit=True)
    add_text(slide, x + 0.16, 3.55, 1.86, 0.48, head, 10.6, WHITE if i == 4 else TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.16, 4.32, 1.86, 0.83, body, 7.0, "C6CBD5" if i == 4 else MUTED, SANS, False, fit=True, line_spacing=1.15)
add_rect(slide, 0.80, 5.86, 11.76, 0.72, DARK)
add_text(slide, 1.02, 6.04, 11.30, 0.34, "12 个月：3 个 90 分垂直产品 · 20 家设计伙伴 · 10 家年度订阅 · 20 个 OPC 标杆应用", 11.5, WHITE, SERIF, True, PP_ALIGN.CENTER, fit=True)
add_footer(slide, "资金比例为建议配置；可在确定轮次规模、优先行业和自建 / 合作边界后进一步细化。")


# 20 — Invitation
slide = prs.slides.add_slide(blank)
set_bg(slide, DARK)
add_header(slide, 20, "PARTNERSHIP", True)
add_rich_text(slide, 0.80, 0.90, 10.8, 1.35, [("需要的不只是资金，\n", WHITE, True), ("而是把行业判断写进软件的合作网络。", GOLD, True)], 24.5, SERIF, True, line_spacing=1.04)
add_text(slide, 0.82, 2.48, 7.5, 0.22, "—  现在出手", 6.8, GOLD_PALE, SANS, True)
inv = [
    ("致投资人", "资本 + 产业资源", "支持底座、行业专家网络、FDE 与 OPC 生态；共同完成 12 个月里程碑。", GREEN),
    ("致企业", "真实场景 + 设计伙伴", "成本价共创或标准高价 FDE；获得专属 Agent 工作系统与优先迭代。", GOLD),
    ("致行业专家", "经验 + 验收标准", "把隐性判断沉淀为 Skill / 工作流；按顾问、项目或长期共建合作。", RED),
    ("致 OPC", "细分业务 + 反馈", "获得 API、Token 扶持与底座；共同打造标杆，并分享收入与能力复利。", BLUE),
]
for i, (head, sub, body, accent) in enumerate(inv):
    x = 0.82 + i * 3.00
    add_rect(slide, x, 2.95, 2.78, 2.62, DARK_CARD, LINE_DARK)
    add_rule(slide, x, 2.95, 2.78, accent, 0.04)
    add_text(slide, x + 0.18, 3.25, 2.42, 0.34, head, 13.4, WHITE, SERIF, True)
    add_text(slide, x + 0.18, 3.79, 2.42, 0.24, sub, 7.5, accent, SANS, True, fit=True)
    add_text(slide, x + 0.18, 4.30, 2.42, 0.84, body, 7.8, "C6CBD5", SANS, False, fit=True, line_spacing=1.15)
add_rect(slide, 0.82, 5.89, 11.70, 0.66, GOLD)
add_text(slide, 1.04, 6.04, 11.24, 0.34, "让每一个行业，都拥有真正懂业务、能把事情做到 90 分的 Agent 软件。", 12.3, DARK, SERIF, True, PP_ALIGN.CENTER, fit=True)
add_rule(slide, 0.82, 6.90, 11.70, LINE_DARK, 0.01)
add_text(slide, 0.82, 7.05, 7.5, 0.18, "AGENT-NATIVE OS · PRE-SEED · 2026", 6.6, "C6CBD5", SANS, True)
add_text(slide, 9.76, 7.05, 2.76, 0.18, "CAPITAL · EXPERTS · FDE · OPC", 6.2, GOLD_PALE, SANS, True, PP_ALIGN.RIGHT)


assert len(prs.slides) == 20
prs.core_properties.title = "Agent 原生软件底座 BP v2"
prs.core_properties.subject = "Pre-Seed investor and strategic partner deck"
prs.core_properties.author = "Agent-Native OS"
prs.core_properties.comments = "v2: pain points, SWOT, expert/FDE/OPC flywheel, funding uses"
prs.save(OUTPUT)
print(OUTPUT)
