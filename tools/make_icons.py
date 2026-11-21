"""生成朝夕的 PWA 图标（日出 + 山丘）。

运行：python tools/make_icons.py
输出：icons/icon-512.png、icon-192.png、apple-touch-icon.png、favicon-32.png
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "icons"
OUT.mkdir(exist_ok=True)

SIZE = 512
SS = 4
W = SIZE * SS


def base_gradient() -> Image.Image:
    top = np.array([255, 231, 190], dtype=float)
    bottom = np.array([218, 99, 50], dtype=float)
    t = np.linspace(0.0, 1.0, W) ** 0.9
    arr = top[None, None, :] * (1.0 - t[None, :, None]) + bottom[None, None, :] * t[None, :, None]
    arr = np.repeat(arr, W, axis=0)
    return Image.fromarray(arr.astype(np.uint8), "RGB").convert("RGBA")


def add_glow(img: Image.Image) -> Image.Image:
    yy, xx = np.mgrid[0:W, 0:W]
    cx, cy = W * 0.5, W * 0.40
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    r_sun, r_glow = W * 0.155, W * 0.48
    glow = np.clip(1.0 - (dist - r_sun) / (r_glow - r_sun), 0.0, 1.0) ** 1.7 * 88
    layer = np.dstack([
        np.full((W, W), 255, dtype=np.uint8),
        np.full((W, W), 240, dtype=np.uint8),
        np.full((W, W), 212, dtype=np.uint8),
        glow.astype(np.uint8),
    ])
    glow_img = Image.fromarray(layer, "RGBA").filter(ImageFilter.GaussianBlur(W * 0.018))
    return Image.alpha_composite(img, glow_img)


def draw_art(img: Image.Image) -> Image.Image:
    draw = ImageDraw.Draw(img)
    cx, cy = W * 0.5, W * 0.40
    r_sun = W * 0.155

    # 太阳外的两圈细环
    for r, alpha, width in ((W * 0.245, 70, W * 0.005), (W * 0.305, 38, W * 0.0035)):
        draw.ellipse(
            [cx - r, cy - r, cx + r, cy + r],
            outline=(255, 246, 228, alpha),
            width=max(1, int(width)),
        )

    # 太阳
    draw.ellipse([cx - r_sun, cy - r_sun, cx + r_sun, cy + r_sun], fill=(255, 247, 229, 255))
    draw.ellipse(
        [cx - r_sun * 0.74, cy - r_sun * 0.74, cx + r_sun * 0.74, cy + r_sun * 0.74],
        fill=(255, 251, 240, 255),
    )
    draw.ellipse(
        [cx - r_sun - W * 0.004, cy - r_sun - W * 0.004,
         cx + r_sun + W * 0.004, cy + r_sun + W * 0.004],
        outline=(255, 243, 218, 90),
        width=max(1, int(W * 0.003)),
    )

    hills = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hills)
    hd.ellipse([W * 0.30, W * 0.70, W * 1.25, W * 1.55], fill=(203, 92, 48, 255))
    hd.ellipse([-W * 0.35, W * 0.78, W * 0.95, W * 1.60], fill=(169, 72, 38, 255))
    hd.ellipse([-W * 0.80, W * 0.88, W * 1.80, W * 2.20], fill=(169, 72, 38, 255))
    img = Image.alpha_composite(img, hills)

    # 山脊上的高光
    line = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    ld = ImageDraw.Draw(line)
    ld.arc([-W * 0.35, W * 0.78, W * 0.95, W * 1.60], start=250, end=290,
           fill=(255, 214, 170, 120), width=max(1, int(W * 0.004)))
    return Image.alpha_composite(img, line)


def main() -> None:
    img = draw_art(add_glow(base_gradient()))
    img = img.resize((SIZE, SIZE), Image.LANCZOS)

    img.save(OUT / "icon-512.png")
    img.resize((192, 192), Image.LANCZOS).save(OUT / "icon-192.png")
    img.resize((180, 180), Image.LANCZOS).save(OUT / "apple-touch-icon.png")
    img.resize((32, 32), Image.LANCZOS).save(OUT / "favicon-32.png")

    print("icons written to", OUT)


if __name__ == "__main__":
    main()
