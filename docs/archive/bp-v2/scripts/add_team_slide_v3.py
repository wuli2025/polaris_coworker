from pathlib import Path
import re

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt


SOURCE = Path("/mnt/c/Users/mi/Desktop/Agent原生软件底座_BP_版_v2.pptx")
OUTPUT = Path("/mnt/c/Users/mi/Desktop/Agent原生软件底座_BP_版_v3_团队背景页.pptx")

LIGHT = "FBF8F1"
WHITE = "FFFDF8"
DARK = "0B1733"
DARK_CARD = "13213F"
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

SERIF = "Noto Serif SC"
SANS = "Noto Sans SC"


def rgb(value):
    return RGBColor.from_string(value)


def set_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = rgb(color)


def add_rect(slide, x, y, w, h, fill, line=None, radius=False):
    kind = MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE if radius else MSO_AUTO_SHAPE_TYPE.RECTANGLE
    shape = slide.shapes.add_shape(kind, Inches(x), Inches(y), Inches(w), Inches(h))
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


def add_bullets(slide, x, y, w, h, items, size=9.0, color=MUTED, accent=GOLD, gap=5):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for idx, item in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(gap)
        p.line_spacing = 1.1
        bullet = p.add_run()
        bullet.text = "▸ "
        bullet.font.name = SANS
        bullet.font.size = Pt(size)
        bullet.font.bold = True
        bullet.font.color.rgb = rgb(accent)
        body = p.add_run()
        body.text = item
        body.font.name = SANS
        body.font.size = Pt(size)
        body.font.color.rgb = rgb(color)
    return box


def add_header(slide, page, section):
    add_text(slide, 0.78, 0.24, 2.8, 0.18, "A  G  E  N  T  -  N  A  T  I  V  E", 6.5, MUTED, SANS, True)
    add_text(slide, 5.35, 0.24, 2.6, 0.18, section.upper(), 6.3, MUTED, SANS, False, PP_ALIGN.CENTER)
    add_text(slide, 11.72, 0.24, 0.82, 0.18, f"{page:02d} / 21", 6.3, MUTED, SANS, False, PP_ALIGN.RIGHT)
    add_rule(slide, 0.78, 0.50, 11.76, LINE, 0.008)


def add_profile_card(
    slide,
    x,
    number,
    status,
    name,
    role,
    bullets,
    proof,
    accent,
    dark=False,
):
    y, w, h = 2.18, 3.67, 3.78
    fill = DARK_CARD if dark else WHITE
    line = LINE_DARK if dark else LINE
    main = WHITE if dark else TEXT
    secondary = "C6CBD5" if dark else MUTED

    add_rect(slide, x, y, w, h, fill, line)
    add_rule(slide, x, y, w, accent, 0.035)
    add_text(slide, x + 0.20, y + 0.18, 0.48, 0.23, number, 7.0, accent, SANS, True)
    add_text(slide, x + 0.74, y + 0.18, w - 0.94, 0.23, status, 6.4, accent, SANS, True, PP_ALIGN.RIGHT)
    add_text(slide, x + 0.20, y + 0.63, w - 0.40, 0.43, name, 18.0, main, SERIF, True, fit=True)
    add_text(slide, x + 0.20, y + 1.14, w - 0.40, 0.30, role, 8.2, accent, SANS, True, fit=True)
    add_rule(slide, x + 0.20, y + 1.58, w - 0.40, LINE_DARK if dark else LINE, 0.008)
    add_bullets(slide, x + 0.20, y + 1.82, w - 0.40, 1.35, bullets, 8.15, secondary, accent, 5)
    add_rect(slide, x + 0.20, y + 3.25, w - 0.40, 0.35, DARK if dark else PALE_GOLD)
    add_text(
        slide,
        x + 0.34,
        y + 3.335,
        w - 0.68,
        0.17,
        proof,
        6.6,
        GOLD_PALE if dark else TEXT,
        SANS,
        True,
        PP_ALIGN.CENTER,
        MSO_ANCHOR.MIDDLE,
        fit=True,
    )


def update_page_numbers(prs):
    pattern = re.compile(r"^\d{2}\s*/\s*\d{2}$")
    for page, slide in enumerate(prs.slides, start=1):
        if page == 1:
            continue
        for shape in slide.shapes:
            if not shape.has_text_frame:
                continue
            if not pattern.match(shape.text.strip()):
                continue
            paragraph = shape.text_frame.paragraphs[0]
            if paragraph.runs:
                paragraph.runs[0].text = f"{page:02d} / 21"
            else:
                shape.text = f"{page:02d} / 21"
            break


prs = Presentation(SOURCE)
slide = prs.slides.add_slide(prs.slide_layouts[0])
set_bg(slide, LIGHT)

add_header(slide, 13, "CORE TEAM")
add_text(slide, 0.78, 0.72, 11.7, 0.54, "核心团队背景", 25.5, TEXT, SERIF, True)
add_text(
    slide,
    0.80,
    1.33,
    11.35,
    0.34,
    "当前以创始人作为产品与架构控制中枢；下一阶段围绕行业产品、FDE 交付与专家判断补齐组织深度。",
    8.3,
    MUTED,
    SANS,
    False,
    fit=True,
)
add_text(
    slide,
    0.80,
    1.68,
    11.35,
    0.35,
    "已验证的是端到端构建速度；团队扩充只围绕把 60 分稳定推到 90 分。",
    12.8,
    TEXT,
    SERIF,
    True,
    fit=True,
)

add_profile_card(
    slide,
    0.80,
    "01",
    "CURRENT · 核心",
    "创始人",
    "产品 / 架构 / 全栈工程",
    [
        "全栈产品设计、系统架构与前后端工程一体化",
        "通用 Agent + 分仓工具 + Skill，2–3 天搭完工作链路",
        "两个月推进 7 个项目，验证 4–5 类垂直 Agent",
    ],
    "1–2 周 · 从需求到 MVP 上线",
    GREEN,
    True,
)

add_profile_card(
    slide,
    4.83,
    "02",
    "CORE MEMBER · 信息待补",
    "[ 姓名 ]",
    "行业产品 / FDE 交付",
    [
        "[ 过往公司 / 职位 / 核心从业年限 ]",
        "[ 代表客户 / 项目 / 可量化业务结果 ]",
        "负责真实流程、工具接入与企业交付闭环",
    ],
    "真实场景 → 90 分验收标准",
    GOLD,
    False,
)

add_profile_card(
    slide,
    8.86,
    "03",
    "EXPERT NETWORK · 信息待补",
    "[ 姓名 / 专家名单 ]",
    "垂直行业专家 / 顾问",
    [
        "[ 细分行业 / 从业年限 / 头部机构经历 ]",
        "[ 代表作品 / 项目 / 专业资质或认证 ]",
        "负责隐性规则、验收标准与行业评测集",
    ],
    "专家判断 → Skill / 工作流",
    RED,
    False,
)

add_rect(slide, 0.80, 6.16, 11.73, 0.50, PALE_GOLD)
add_text(
    slide,
    1.02,
    6.28,
    11.29,
    0.22,
    "组织原则：架构控制中枢 × 行业专家网络 × FDE 真实交付，把个人经验沉淀为平台复利。",
    9.0,
    TEXT,
    SERIF,
    True,
    PP_ALIGN.CENTER,
    MSO_ANCHOR.MIDDLE,
    fit=True,
)
add_rule(slide, 0.78, 7.03, 11.76, LINE, 0.008)
add_text(
    slide,
    0.78,
    7.10,
    11.76,
    0.16,
    "方括号内容为待补充信息：建议优先填写姓名、过往公司 / 职位、行业年限、1–2 项量化成果与当前负责模块。",
    6.5,
    MUTED,
    SANS,
    False,
)

# Move the newly created slide directly after the existing team/execution slide.
sld_id_list = prs.slides._sldIdLst
new_slide_id = sld_id_list[-1]
sld_id_list.remove(new_slide_id)
sld_id_list.insert(12, new_slide_id)

update_page_numbers(prs)
prs.save(OUTPUT)
print(OUTPUT)
