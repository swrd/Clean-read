# 英文版宣传图生成：在中文原版 PNG 上做"文字区擦除 + 英文重排"。
# Logo 与渐变背景保持原像素，仅文字区域按逐行水平渐变插值抹除后绘制英文，
# 保证与原版样式 100% 一致。可重复运行（总是从 zh 原图出发）。
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M_ZH = os.path.join(ROOT, "store-assets", "promo-marquee-1400x560.png")
M_EN = os.path.join(ROOT, "store-assets", "en", "promo-marquee-1400x560.png")
S_ZH = os.path.join(ROOT, "store-assets", "promo-small-440x280.png")
S_EN = os.path.join(ROOT, "store-assets", "en", "promo-small-440x280.png")

F_BOLD = "C:/Windows/Fonts/segoeuib.ttf"
F_REG = "C:/Windows/Fonts/segoeui.ttf"

DOT_COLOR = (169, 201, 248)          # 原版圆点浅蓝（实测）
SUB_ALPHA = 216                       # 副标题半透明白


def erase_rect(im, x0, y0, x1, y1, pad=10):
    """逐行水平渐变插值擦除矩形：取矩形左右两侧 pad 像素均值，行内线性过渡。
    背景是对角平滑渐变，行内插值几乎无损。"""
    px = im.load()
    w, h = im.size
    for y in range(y0, y1):
        if x1 + pad + 8 < w:            # 右侧有干净背景 → 向右取样
            rs = [px[x, y] for x in range(min(w - 1, x1 + pad), min(w, x1 + pad + 8))]
        else:                           # 贴右缘 → 向矩形内侧取样（擦除前该行右端即背景）
            rs = [px[x, y] for x in range(max(0, x1 - 8), x1)]
        ls = [px[x, y] for x in range(max(0, x0 - pad - 8), max(0, x0 - pad))]
        l = tuple(sum(c[i] for c in ls) / len(ls) for i in range(3))
        r = tuple(sum(c[i] for c in rs) / len(rs) for i in range(3))
        span = x1 - x0
        for x in range(x0, x1):
            t = (x - x0) / span
            px[x, y] = (round(l[0] + (r[0] - l[0]) * t),
                        round(l[1] + (r[1] - l[1]) * t),
                        round(l[2] + (r[2] - l[2]) * t))


def fit_font(path, size, text, max_w, draw):
    """字号自动收缩到不超宽。"""
    while size > 10:
        f = ImageFont.truetype(path, size)
        if draw.textlength(text, font=f) <= max_w:
            return f
        size -= 1
    return ImageFont.truetype(path, size)


def residual_white(im, box, thresh=230):
    """擦除区残留近白像素数（应接近 0）。"""
    px = im.load()
    x0, y0, x1, y1 = box
    return sum(1 for y in range(y0, y1) for x in range(x0, x1)
               if px[x, y][0] > thresh and px[x, y][1] > thresh and px[x, y][2] > thresh)


def build(src, dst, erase_box, jobs):
    im = Image.open(src).convert("RGB")
    erase_rect(im, *erase_box)
    resid = residual_white(im, erase_box)
    overlay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    for kind, *args in jobs:
        if kind == "text":
            x, y, text, font_path, size, color, alpha, max_w = args
            f = fit_font(font_path, size, text, max_w, d)
            d.text((x, y), text, font=f, fill=(*color, alpha), anchor="lm")
        elif kind == "dot":
            cx, cy, r = args
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*DOT_COLOR, 255))
    out = Image.alpha_composite(im.convert("RGBA"), overlay).convert("RGB")
    out.save(dst)
    print(f"{os.path.basename(dst)}: 擦除区残留近白像素={resid} (期望≈0)")


# ---- marquee 1400x560 ----
# 原版几何（实测）：书 Logo x<411 不动；标题 y116-222 x516-951；
# 副标题带 y~228-262；三行功能 y 中心 296/348/400，文字 x532 起，
# 圆点 (520,280) (520,332) (518,386)
build(M_ZH, M_EN, (460, 100, 1395, 435), [
    ("text", 514, 169, "Clean Read", F_BOLD, 100, (255, 255, 255), 255, 860),
    ("text", 517, 245, "A focused reading mode", F_REG, 30, (255, 255, 255), SUB_ALPHA, 860),
    ("dot", 520, 280, 5.5),
    ("text", 532, 296, "One click: ads, sidebars, comments — all gone", F_REG, 38, (255, 255, 255), 255, 855),
    ("dot", 520, 332, 5.5),
    ("text", 532, 348, "Code blocks kept as-is, highlighted, hover to copy", F_REG, 38, (255, 255, 255), 255, 855),
    ("dot", 518, 386, 5.5),
    ("text", 532, 400, "Position memory: always resume where you left off", F_REG, 38, (255, 255, 255), 255, 855),
])

# ---- small 440x280 ----
# 原版几何：书 Logo x<141；标题带 y64-104 x182-354；副标题 y~112-135；
# 两行功能 cy156/188，文字 x206 起，圆点 (184,154) (184,186)
build(S_ZH, S_EN, (160, 50, 372, 208), [
    ("text", 181, 84, "Clean Read", F_BOLD, 36, (255, 255, 255), 255, 240),
    ("text", 183, 122, "A focused reading mode", F_REG, 14, (255, 255, 255), SUB_ALPHA, 240),
    ("dot", 184, 154, 3.2),
    ("text", 206, 156, "Ads, sidebars, comments — gone", F_REG, 16, (255, 255, 255), 255, 220),
    ("dot", 184, 186, 3.2),
    ("text", 206, 188, "Code highlight, one-click copy", F_REG, 16, (255, 255, 255), 255, 220),
])

from PIL import Image as I
for p in (M_EN, S_EN):
    print(p, I.open(p).size)
