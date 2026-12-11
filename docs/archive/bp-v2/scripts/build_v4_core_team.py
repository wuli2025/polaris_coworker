from pathlib import Path
import re

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt


SOURCE = Path("/mnt/c/Users/mi/Desktop/Agent原生软件底座_BP_版_v2.pptx")
OUTPUT = Path("/mnt/c/Users/mi/Desktop/Agent原生软件底座_BP_版_v4_核心团队.pptx")

LIGHT = "FBF8F1"
WHITE = "FFFDF8"
DARK = "0B1733"
TEXT = "182033"
MUTED = "6F6C66"
GOLD = "D2AE52"
GOLD_PALE = "E8D69D"
GREEN = "1F6653"
BLUE = "355C8A"
LINE = "DDD6C8"
SOFT_GOLD = "F2E7C4"
SERIF = "Noto Serif SC"
SANS = "Noto Sans SC"


def rgb(value):
    return RGBColor.from_string(value)


def set_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = rgb(color)


def add_rect(slide, x, y, w, h, fill, line=None):
    shape = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.RECTANGLE,
        Inches(x), Inches(y), Inches(w), Inches(h),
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
    slide, x, y, w, h, text, size=12, color=TEXT, font=SANS,
    bold=False, align=PP_ALIGN.LEFT, valign=MSO_ANCHOR.TOP,
    fit=False, line_spacing=1.05,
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
    run = p.add_run()
    run.text = text
    run.font.name = font
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = rgb(color)
    return box


def add_rich_text(slide, x, y, w, h, runs, size=28, font=SERIF):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.line_spacing = 1.0
    for content, color in runs:
        run = p.add_run()
        run.text = content
        run.font.name = font
        run.font.size = Pt(size)
        run.font.bold = True
        run.font.color.rgb = rgb(color)
    return box


def add_header(slide):
    add_text(slide, 0.78, 0.24, 2.8, 0.18,
             "A  G  E  N  T  -  N  A  T  I  V  E", 6.5, MUTED, SANS, True)
    add_text(slide, 5.35, 0.24, 2.6, 0.18,
             "CORE TEAM", 6.3, MUTED, SANS, False, PP_ALIGN.CENTER)
    add_text(slide, 11.72, 0.24, 0.82, 0.18,
             "13 / 21", 6.3, MUTED, SANS, False, PP_ALIGN.RIGHT)
    add_rule(slide, 0.78, 0.50, 11.76, LINE, 0.008)


def add_bottom_role_card(slide, x, accent, number, label, title, english, body, tags):
    y, w, h = 4.18, 5.73, 2.30
    add_rect(slide, x, y, w, h, WHITE, LINE)
    add_rule(slide, x, y, w, accent, 0.032)
    add_text(slide, x + 0.22, y + 0.20, 0.70, 0.18,
             f"CORE {number}", 6.2, accent, SANS, True)
    add_text(slide, x + 0.95, y + 0.20, w - 1.17, 0.18,
             label, 6.1, MUTED, SANS, True, PP_ALIGN.RIGHT)
    add_text(slide, x + 0.22, y + 0.55, w - 0.44, 0.42,
             title, 19.5, TEXT, SERIF, True, fit=True)
    add_text(slide, x + 0.22, y + 1.03, w - 0.44, 0.23,
             english, 7.4, accent, SANS, True, fit=True)
    add_text(slide, x + 0.22, y + 1.39, w - 0.44, 0.44,
             body, 9.0, MUTED, SANS, False, fit=True, line_spacing=1.12)
    add_text(slide, x + 0.22, y + 2.03, w - 0.44, 0.18,
             f"→  {tags}", 6.5, accent, SANS, True, fit=True)


def update_page_numbers(prs):
    pattern = re.compile(r"^\d{2}\s*/\s*\d{2}$")
    for page, slide in enumerate(prs.slides, start=1):
        if page == 1:
            continue
        for shape in slide.shapes:
            if not shape.has_text_frame or not pattern.match(shape.text.strip()):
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
add_header(slide)

add_text(slide, 0.78, 0.90, 2.2, 0.20,
         "——  核 心 团 队", 7.0, GOLD, SANS, True)
add_rich_text(
    slide, 0.78, 1.20, 8.6, 0.60,
    [("三位核心，", TEXT), ("一套引擎。", GOLD)],
    28.0, SERIF,
)
add_text(
    slide, 0.80, 1.90, 10.8, 0.30,
    "精简的 pre-seed 组织——围绕平台架构、行业交付与商业资本三件事建立核心责任制。",
    8.5, MUTED, SANS, False, fit=True,
)

# Founder / architecture control center.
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

# Organization connector, inspired by the supplied reference.
add_rect(slide, 6.655, 3.58, 0.012, 0.34, LINE)
add_rect(slide, 3.665, 3.91, 6.00, 0.012, LINE)
add_rect(slide, 3.665, 3.91, 0.012, 0.27, LINE)
add_rect(slide, 9.653, 3.91, 0.012, 0.27, LINE)

add_bottom_role_card(
    slide, 0.80, GREEN, "02", "TECH / OPC / FDE",
    "CTO · OPC 对接负责人",
    "CTO / Head of FDE Engineering & Delivery",
    "负责行业工作流及从 60 分到 90 分的交付。",
    "OPC 对接  ·  行业工作流  ·  FDE 深度交付",
)
add_bottom_role_card(
    slide, 6.80, GOLD, "03", "BUSINESS / CAPITAL",
    "CFO",
    "Head of Business Development & Capital Partnerships",
    "负责企业客户、战略合作、融资对接和投资人关系。",
    "企业客户  ·  战略合作  ·  融资与投资人关系",
)

add_rect(slide, 0.80, 6.68, 11.73, 0.25, SOFT_GOLD)
add_text(
    slide, 1.00, 6.735, 11.33, 0.14,
    "架构定方向  ·  CTO 做深交付  ·  CFO 连接客户与资本",
    6.8, TEXT, SANS, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, fit=True,
)
add_rule(slide, 0.78, 7.03, 11.76, LINE, 0.008)
add_text(slide, 0.78, 7.10, 7.0, 0.16,
         "AGENT-NATIVE OS · CORE TEAM · PRE-SEED 2026", 6.5, MUTED, SANS, True)
add_text(slide, 9.0, 7.10, 3.54, 0.16,
         "ARCHITECTURE · DELIVERY · CAPITAL", 6.3, GOLD, SANS, True, PP_ALIGN.RIGHT)

# Insert after the existing Team & Execution slide (slide 12).
sld_id_list = prs.slides._sldIdLst
new_slide_id = sld_id_list[-1]
sld_id_list.remove(new_slide_id)
sld_id_list.insert(12, new_slide_id)
update_page_numbers(prs)
prs.save(OUTPUT)
print(OUTPUT)
