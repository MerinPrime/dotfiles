#!/usr/bin/env python3
import os
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageChops

def generate_frosted_noise(width, height, factor=0.12):
    """Generates 1px monochrome Gaussian micro-noise (intensity ~2.8-3.2%)."""
    b1 = os.urandom(width * height)
    b2 = os.urandom(width * height)
    b3 = os.urandom(width * height)
    i1 = Image.frombytes("L", (width, height), b1)
    i2 = Image.frombytes("L", (width, height), b2)
    i3 = Image.frombytes("L", (width, height), b3)
    # Sum/average of 3 uniform distributions = Gaussian bell curve
    g = Image.blend(Image.blend(i1, i2, 0.5), i3, 0.333333)
    lut = [int(round(128 + (b - 127.5) * factor)) for b in range(256)]
    noise_l = g.point(lut)
    return Image.merge("RGB", (noise_l, noise_l, noise_l))

def generate_wallpapers(
    src_path="/home/merin/Downloads/1d9e944cffa74efd8ac530539fd7130d.png",
    out_dir="/home/merin/.config/ags/assets",
    width=3440,
    height=1440,
    top_border=52,
    gaps_out=12,
    radius=24,
    blur_radius=10,
    saturation_boost=1.14,
    dim_rgba=(8, 8, 12, 0.22),
    feather_radius=0.9,
    prefix=""
):
    os.makedirs(out_dir, exist_ok=True)
    if not os.path.exists(src_path):
        print(f"Error: source image not found at {src_path}", file=sys.stderr)
        return False

    print(f"Loading {src_path} for target {width}x{height}...")
    src = Image.open(src_path).convert("RGBA")
    sw, sh = src.size

    # 1. Cover / center-crop
    scale = max(width / sw, height / sh)
    rw = int(round(sw * scale))
    rh = int(round(sh * scale))
    resized = src.resize((rw, rh), Image.Resampling.LANCZOS)

    left = (rw - width) // 2
    top = (rh - height) // 2
    cropped = resized.crop((left, top, left + width, top + height))

    # 2. Gaussian blur 9-11px (radius=10) + Vibrancy / Saturation boost (114%)
    blurred_rgb = cropped.convert("RGB").filter(ImageFilter.GaussianBlur(radius=blur_radius))
    blurred_rgb = ImageEnhance.Color(blurred_rgb).enhance(saturation_boost)
    blurred_rgba = blurred_rgb.convert("RGBA")

    # 3. Dim tint: rgba(8, 8, 12, 0.22)
    dim_r, dim_g, dim_b, dim_a = dim_rgba
    tint_overlay = Image.new("RGBA", (width, height), (dim_r, dim_g, dim_b, int(round(255 * dim_a))))
    tinted = Image.alpha_composite(blurred_rgba, tint_overlay)

    # 4. Frosted Micro-Grain (Gaussian monochrome 1px noise)
    noise_rgb = generate_frosted_noise(width, height, factor=0.12)
    full_blur_rgb = ImageChops.soft_light(tinted.convert("RGB"), noise_rgb)
    full_blur = full_blur_rgb.convert("RGBA")

    # Save wallpaper_full_blur.png
    full_path = os.path.join(out_dir, f"{prefix}wallpaper_full_blur.png")
    full_blur.convert("RGB").save(full_path, format="PNG", optimize=True)
    print(f"Saved: {full_path}")

    # 5. Edge blur with feathered rounded cutout (no 1px outline)
    x0 = gaps_out
    y0 = top_border
    x1 = width - gaps_out - 1
    y1 = height - gaps_out - 1

    # 4x supersampled mask for accurate rounded corners
    ss = 4
    mask_ss = Image.new("L", (width * ss, height * ss), 0)
    d_mask = ImageDraw.Draw(mask_ss)
    d_mask.rounded_rectangle(
        [x0 * ss, y0 * ss, x1 * ss, y1 * ss],
        radius=radius * ss,
        fill=255
    )
    mask = mask_ss.resize((width, height), Image.Resampling.LANCZOS)
    
    # 2-3px micro-feathering (растушёвка) to blend smoothly without sharp knife edge
    if feather_radius > 0:
        mask = mask.filter(ImageFilter.GaussianBlur(radius=feather_radius))

    edge_blur = full_blur.copy()
    edge_blur.paste(cropped, (0, 0), mask)

    # Save wallpaper_edge_blur.png (no 1px border)
    edge_path = os.path.join(out_dir, f"{prefix}wallpaper_edge_blur.png")
    edge_blur.convert("RGB").save(edge_path, format="PNG", optimize=True)
    print(f"Saved: {edge_path}")
    return True

if __name__ == "__main__":
    src = "/home/merin/Downloads/1d9e944cffa74efd8ac530539fd7130d.png"
    out = "/home/merin/.config/ags/assets"
    # Primary DP-1: 3440x1440
    generate_wallpapers(
        src, out,
        width=3440, height=1440,
        top_border=52, gaps_out=12, radius=24,
        blur_radius=10, saturation_boost=1.14,
        dim_rgba=(8, 8, 12, 0.22), feather_radius=0.9,
        prefix=""
    )
    # Secondary HDMI-A-1: 1920x1080
    generate_wallpapers(
        src, out,
        width=1920, height=1080,
        top_border=52, gaps_out=12, radius=24,
        blur_radius=10, saturation_boost=1.14,
        dim_rgba=(8, 8, 12, 0.22), feather_radius=0.9,
        prefix="1080_"
    )
