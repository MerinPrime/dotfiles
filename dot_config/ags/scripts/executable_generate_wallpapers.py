#!/usr/bin/env python3
import os
import sys
import shutil
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageChops

def generate_frosted_noise(width, height, factor=0.12):
    tw, th = 256, 256
    b1 = os.urandom(tw * th)
    b2 = os.urandom(tw * th)
    b3 = os.urandom(tw * th)
    i1 = Image.frombytes("L", (tw, th), b1)
    i2 = Image.frombytes("L", (tw, th), b2)
    i3 = Image.frombytes("L", (tw, th), b3)
    g = Image.blend(Image.blend(i1, i2, 0.5), i3, 0.333333)
    lut = [int(round(128 + (b - 127.5) * factor)) for b in range(256)]
    tile_l = g.point(lut)
    
    tile_rgb = Image.merge("RGB", (tile_l, tile_l, tile_l))
    tiled = Image.new("RGB", (width, height))
    for x in range(0, width, tw):
        for y in range(0, height, th):
            tiled.paste(tile_rgb, (x, y))
    return tiled

def generate_wallpapers(
    src_path,
    out_dir="/home/merin/.config/ags/assets",
    width=3440,
    height=1440,
    top_border=52,
    gaps_out=12,
    radius=24,
    blur_radius=5,
    saturation_boost=1.14,
    dim_rgba=(8, 8, 12, 0.22),
    prefix="",
    suffix=""
):
    os.makedirs(out_dir, exist_ok=True)
    if not os.path.exists(src_path):
        print(f"Error: source image not found at {src_path}", file=sys.stderr)
        return False

    src = Image.open(src_path).convert("RGBA")
    sw, sh = src.size

    # 1. Cover / center-crop
    scale = max(width / sw, height / sh)
    rw = int(round(sw * scale))
    rh = int(round(sh * scale))
    resized = src.resize((rw, rh), Image.Resampling.BILINEAR)

    left = (rw - width) // 2
    top = (rh - height) // 2
    cropped = resized.crop((left, top, left + width, top + height))

    # 2. Fast Gaussian blur: downscale 2x, blur, scale back
    half_w, half_h = width // 2, height // 2
    small = cropped.resize((half_w, half_h), Image.Resampling.BILINEAR)
    small_blur = small.convert("RGB").filter(ImageFilter.GaussianBlur(radius=blur_radius))
    blurred_rgb = small_blur.resize((width, height), Image.Resampling.BILINEAR)
    blurred_rgb = ImageEnhance.Color(blurred_rgb).enhance(saturation_boost)
    blurred_rgba = blurred_rgb.convert("RGBA")

    # 3. Dim tint: rgba(8, 8, 12, 0.22)
    dim_r, dim_g, dim_b, dim_a = dim_rgba
    tint_overlay = Image.new("RGBA", (width, height), (dim_r, dim_g, dim_b, int(round(255 * dim_a))))
    tinted = Image.alpha_composite(blurred_rgba, tint_overlay)

    # 4. Frosted noise
    noise_rgb = generate_frosted_noise(width, height, factor=0.12)
    full_blur = ImageChops.soft_light(tinted.convert("RGB"), noise_rgb).convert("RGBA")

    # Save full blur
    full_path = os.path.join(out_dir, f"{prefix}wallpaper_full_blur{suffix}.png")
    full_blur.convert("RGB").save(full_path, format="PNG", compress_level=1)
    if suffix:
        def_full_path = os.path.join(out_dir, f"{prefix}wallpaper_full_blur.png")
        try:
            shutil.copyfile(full_path, def_full_path)
        except Exception:
            pass

    # 5. Mask with ss=2
    ss = 2
    mask_ss = Image.new("L", (width * ss, height * ss), 0)
    d = ImageDraw.Draw(mask_ss)
    x0 = gaps_out * ss
    y0 = top_border * ss
    x1 = (width - gaps_out - 1) * ss
    y1 = (height - gaps_out - 1) * ss
    d.rounded_rectangle([x0, y0, x1, y1], radius=radius * ss, fill=255)
    mask = mask_ss.resize((width, height), Image.Resampling.BILINEAR).filter(ImageFilter.GaussianBlur(radius=0.9))

    edge_blur = full_blur.copy()
    edge_blur.paste(cropped, (0, 0), mask)

    edge_path = os.path.join(out_dir, f"{prefix}wallpaper_edge_blur{suffix}.png")
    edge_blur.convert("RGB").save(edge_path, format="PNG", compress_level=1)
    if suffix:
        def_edge_path = os.path.join(out_dir, f"{prefix}wallpaper_edge_blur.png")
        try:
            shutil.copyfile(edge_path, def_edge_path)
        except Exception:
            pass

    return True

if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "/home/merin/.config/active-theme/wallpaper"
    if os.path.islink(src):
        src = os.path.realpath(src)
    if not os.path.exists(src):
        src = "/home/merin/Downloads/1d9e944cffa74efd8ac530539fd7130d.png"

    suffix = f"_{sys.argv[2]}" if len(sys.argv) > 2 else ""
    out = "/home/merin/.config/ags/assets"

    # Primary DP-1: 3440x1440
    generate_wallpapers(src, out, width=3440, height=1440, top_border=52, gaps_out=12, radius=24, prefix="", suffix=suffix)
    # Secondary HDMI-A-1: 1920x1080
    generate_wallpapers(src, out, width=1920, height=1080, top_border=52, gaps_out=12, radius=24, prefix="1080_", suffix=suffix)
    print("Wallpapers generated successfully.")
