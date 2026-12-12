# -*- coding: utf-8 -*-
"""生成 PWA 图标：毛毡底 + 象牙牌 + 朱红「筋」。用法: python scripts/gen_icons.py"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')
os.makedirs(OUT, exist_ok=True)

FELT = (18, 33, 27)         # --felt
IVORY = (241, 233, 214)     # --ivory
IVORY_BASE = (220, 208, 182)
IVORY_HI = (255, 253, 244)
VERM = (200, 64, 47)        # --verm
# 「筋」用楷体最有牌味。按顺序找第一个存在的字体；别的系统用环境变量 SUJI_ICON_FONT 指定。
FONT_CANDIDATES = [
    os.environ.get('SUJI_ICON_FONT'),
    r'C:\Windows\Fonts\STKAITI.TTF',   # 华文楷体
    r'C:\Windows\Fonts\simkai.ttf',    # 楷体
]
FONT = next((p for p in FONT_CANDIDATES if p and os.path.exists(p)), None)
if not FONT:
    raise SystemExit('找不到楷体字体，请用环境变量 SUJI_ICON_FONT 指定一个 .ttf/.ttc')
SS = 4                      # 超采样倍数，抗锯齿


def tile(width):
    """一张立着的牌：上 82% 象牙牌面渐变到底座，牌面中央朱红「筋」"""
    tw, th = width, round(width * 1.5)
    r = round(tw * 0.12)
    face_bottom = round(th * 0.82)

    t = Image.new('RGBA', (tw, th), (0, 0, 0, 0))
    d = ImageDraw.Draw(t)
    for y in range(th):
        k = max(0.0, (y - face_bottom) / (th - face_bottom))
        d.line([(0, y), (tw - 1, y)], fill=tuple(round(a + (b - a) * k) for a, b in zip(IVORY, IVORY_BASE)))

    mask = Image.new('L', (tw, th), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, tw - 1, th - 1], radius=r, fill=255)
    t.putalpha(mask)

    d = ImageDraw.Draw(t)
    hi = max(SS, round(tw * 0.02))
    d.rounded_rectangle([r // 2, r // 2, tw - 1 - r // 2, r // 2 + hi], radius=hi, fill=IVORY_HI)
    f = ImageFont.truetype(FONT, round(tw * 0.66))
    d.text((tw // 2, round(face_bottom * 0.53)), '筋', font=f, fill=VERM, anchor='mm')
    return t


def icon(size, tile_ratio, rounded):
    """size: 边长; tile_ratio: 牌宽占画布比例; rounded: 画布圆角(圆角外透明)"""
    s = size * SS
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    bg = ImageDraw.Draw(img)
    if rounded:
        bg.rounded_rectangle([0, 0, s - 1, s - 1], radius=round(s * 0.23), fill=FELT)
    else:
        bg.rectangle([0, 0, s - 1, s - 1], fill=FELT)

    t = tile(round(s * tile_ratio))
    img.alpha_composite(t, ((s - t.width) // 2, (s - t.height) // 2))
    return img.resize((size, size), Image.LANCZOS)


icon(512, 0.50, True).save(os.path.join(OUT, 'icon-512.png'))
icon(192, 0.50, True).save(os.path.join(OUT, 'icon-192.png'))
icon(512, 0.38, False).save(os.path.join(OUT, 'maskable-512.png'))   # 整张收在中央 80% 安全区
icon(180, 0.50, False).save(os.path.join(OUT, 'apple-touch-icon.png'))
print('icons ->', os.path.abspath(OUT))
