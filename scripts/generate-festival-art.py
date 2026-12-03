"""Render the original Festival With Friends artwork into locally served WebP files."""

from colorsys import rgb_to_hsv, hsv_to_rgb
from math import cos, pi, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public"
PALETTES = {
    "gift-box": ("26395e", "f2cd80", "bow"),
    "star": ("472d67", "ffe69d", "star"),
    "firework": ("673042", "ffb587", "burst"),
    "letter": ("bb784c", "ffe4b1", "letter"),
    "gold-box": ("af7637", "fff0bc", "bow"),
    "silver-box": ("426379", "e7f5ff", "bow"),
    "ribbon-box": ("67495f", "f7aacd", "bow"),
    "confetti-box": ("225849", "c9edb2", "confetti"),
    "heart-box": ("7e394c", "ffc3c8", "heart"),
    "snow-box": ("315379", "c4e4ff", "snow"),
}


def rgb(hex_color):
    return tuple(int(hex_color[index:index + 2], 16) for index in (0, 2, 4))


def shade(color, scale):
    hue, saturation, value = rgb_to_hsv(*(part / 255 for part in color))
    return tuple(round(part * 255) for part in hsv_to_rgb(hue, saturation, min(1, value * scale)))


def polygon(draw, center, points, color):
    draw.polygon([(round(center[0] + x), round(center[1] + y)) for x, y in points], fill=color)


def gift(key, palette):
    base, ribbon, mark = rgb(palette[0]), rgb(palette[1]), palette[2]
    image = Image.new("RGBA", (240, 240))
    draw = ImageDraw.Draw(image)
    draw.ellipse((36, 173, 209, 218), fill=(8, 12, 24, 165))
    image = image.filter(ImageFilter.GaussianBlur(14))
    draw = ImageDraw.Draw(image)

    if mark == "letter":
        draw.rounded_rectangle((33, 63, 207, 181), radius=15, fill=base, outline=ribbon, width=2)
        draw.polygon([(35, 174), (117, 109), (205, 174)], fill=shade(base, 1.18))
        draw.polygon([(36, 67), (120, 137), (203, 67)], fill=shade(ribbon, 0.94))
        draw.ellipse((103, 117, 137, 151), fill=shade(base, 0.76), outline=ribbon, width=1)
        draw.line((113, 132, 127, 132), fill=ribbon, width=2)
        draw.line((120, 125, 120, 139), fill=ribbon, width=2)
    else:
        draw.polygon([(49, 83), (145, 54), (198, 88), (104, 115)], fill=shade(base, 1.8))
        draw.polygon([(49, 84), (105, 112), (105, 194), (49, 163)], fill=shade(base, 0.88))
        draw.polygon([(105, 112), (197, 88), (197, 166), (105, 195)], fill=base)
        draw.line((51, 86, 106, 115, 196, 91), fill=shade(base, 2.2), width=3)
        draw.line((53, 161, 105, 190, 195, 162), fill=shade(base, 0.75), width=3)
        draw.polygon([(72, 70), (86, 66), (140, 100), (140, 185), (125, 190), (125, 104)], fill=ribbon)
        draw.polygon([(52, 118), (105, 145), (197, 120), (197, 134), (105, 160), (52, 132)], fill=shade(ribbon, 0.83))
        draw.line((127, 181, 127, 105, 76, 73), fill=shade(ribbon, 1.1), width=2)

        if mark == "bow":
            draw.ellipse((82, 42, 122, 72), fill=ribbon, outline=shade(ribbon, 0.69), width=3)
            draw.ellipse((115, 34, 158, 66), fill=ribbon, outline=shade(ribbon, 0.69), width=3)
            draw.ellipse((111, 55, 129, 71), fill=shade(ribbon, 1.15))
            draw.line((123, 63, 152, 80), fill=shade(ribbon, 1.1), width=8)
        elif mark == "star":
            axes = [(sin(i*pi/5) * (28 if i % 2 == 0 else 12),
                     -cos(i*pi/5) * (28 if i % 2 == 0 else 12)) for i in range(10)]
            polygon(draw, (123, 60), axes, ribbon)
        elif mark == "heart":
            draw.ellipse((99, 42, 125, 66), fill=ribbon)
            draw.ellipse((120, 42, 146, 66), fill=ribbon)
            draw.polygon([(102, 57), (143, 57), (123, 79)], fill=ribbon)
        elif mark == "confetti":
            for x, y, color in [(103, 62, ribbon), (144, 44, (240, 176, 162)), (132, 76, (242, 214, 132)),
                                (162, 70, (190, 165, 255)), (112, 34, (242, 214, 132))]:
                draw.rounded_rectangle((x-3, y-3, x+3, y+3), radius=2, fill=color)
        else:
            for ray in range(8):
                angle = ray * pi / 4
                x, y = cos(angle), sin(angle)
                radius = 23 if mark == "snow" or ray % 2 == 0 else 31
                draw.line((125 + 6*x, 55 + 6*y, 125 + radius*x, 55 + radius*y), fill=ribbon, width=3)
                if mark == "snow":
                    dx, dy = 5*cos(angle + pi/2), 5*sin(angle + pi/2)
                    tip = (125 + radius*x, 55 + radius*y)
                    draw.line((tip, (125 + 15*x + dx, 55 + 15*y + dy)), fill=ribbon, width=2)
                    draw.line((tip, (125 + 15*x - dx, 55 + 15*y - dy)), fill=ribbon, width=2)

    image.resize((160, 160), Image.Resampling.LANCZOS).save(PUBLIC / f"gifts/{key}.webp", lossless=True)


def firework_field():
    random = Random(27)
    image = Image.new("RGBA", (1440, 880))
    draw = ImageDraw.Draw(image)

    for _ in range(320):
        x, y = random.randint(0, 1440), random.randint(0, 880)
        size = random.choice((1, 1, 1, 2))
        draw.ellipse((x, y, x + size, y + size), fill=(255, 224, 164, random.randint(18, 148)))

    for cx, cy, span, color in [
        (1150, 230, 202, (250, 196, 112)),
        (1320, 575, 175, (177, 153, 249)),
        (725, 445, 110, (246, 175, 112)),
        (76, 175, 94, (166, 172, 235)),
    ]:
        for ray in range(75):
            angle = (ray + random.uniform(-0.4, 0.4))*2*pi/75
            radius = span * random.uniform(0.38, 1.16)
            for dot in range(1, 18):
                fraction = dot/18
                transparency = int((1 - fraction**2) * random.uniform(24, 140))
                x = cx + cos(angle)*radius*fraction
                y = cy + sin(angle)*radius*fraction + 30*fraction**2
                size = 1 if dot < 10 else 2
                draw.ellipse((x, y, x + size, y + size), fill=(*color, transparency))
    image.save(PUBLIC / "art/midnight-sky.webp", quality=82, method=6)


def favicon():
    image = Image.new("RGBA", (128, 128))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((5, 5, 123, 123), radius=35, fill=(19, 29, 56), outline=(233, 193, 124), width=3)
    polygon(draw, (64, 64), [(0,-40), (9,-10), (40,0), (9,10), (0,40), (-9,10), (-40,0), (-9,-10)],
            (239, 201, 133))
    image.resize((64, 64), Image.Resampling.LANCZOS).save(PUBLIC / "icon.png")


if __name__ == "__main__":
    (PUBLIC / "gifts").mkdir(parents=True, exist_ok=True)
    (PUBLIC / "art").mkdir(parents=True, exist_ok=True)
    for gift_key, gift_palette in PALETTES.items():
        gift(gift_key, gift_palette)
    firework_field()
    favicon()
