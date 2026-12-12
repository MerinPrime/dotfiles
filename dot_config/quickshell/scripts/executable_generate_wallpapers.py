#!/usr/bin/env python3
import os
import shutil
import subprocess
import sys

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

VIDEO_EXTS = (".mp4", ".webm", ".mkv", ".mov")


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
    out_dir=os.path.expanduser("~/.config/quickshell/assets"),
    width=3440,
    height=1440,
    top_border=52,
    gaps_out=12,
    radius=24,
    blur_radius=5,
    saturation_boost=1.14,
    dim_rgba=(8, 8, 12, 0.22),
    prefix="",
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
    small_blur = small.convert("RGB").filter(
        ImageFilter.GaussianBlur(radius=blur_radius)
    )
    blurred_rgb = small_blur.resize((width, height), Image.Resampling.BILINEAR)
    blurred_rgb = ImageEnhance.Color(blurred_rgb).enhance(saturation_boost)
    blurred_rgba = blurred_rgb.convert("RGBA")

    # 3. Dim tint: rgba(8, 8, 12, 0.22)
    dim_r, dim_g, dim_b, dim_a = dim_rgba
    tint_overlay = Image.new(
        "RGBA", (width, height), (dim_r, dim_g, dim_b, int(round(255 * dim_a)))
    )
    tinted = Image.alpha_composite(blurred_rgba, tint_overlay)

    # 4. Frosted noise
    noise_rgb = generate_frosted_noise(width, height, factor=0.12)
    full_blur = ImageChops.soft_light(tinted.convert("RGB"), noise_rgb).convert("RGBA")

    # Save full blur (both next and active)
    next_full = os.path.join(out_dir, f"{prefix}wallpaper_full_blur_next.png")
    def_full = os.path.join(out_dir, f"{prefix}wallpaper_full_blur.png")
    full_blur.convert("RGB").save(next_full, format="PNG", compress_level=1)
    try:
        shutil.copyfile(next_full, def_full)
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
    mask = mask_ss.resize((width, height), Image.Resampling.BILINEAR).filter(
        ImageFilter.GaussianBlur(radius=0.9)
    )

    edge_blur = full_blur.copy()
    edge_blur.paste(cropped, (0, 0), mask)

    # Transparent-center tinted edge overlay for real-time Hyprland blur over video wallpapers
    inv_mask = ImageChops.invert(mask)
    edge_alpha = inv_mask.point(lambda a: int(round(a * 0.28)))
    edge_frame = Image.new("RGBA", (width, height), (8, 8, 12, 0))
    edge_frame.putalpha(edge_alpha)
    next_frame = os.path.join(out_dir, f"{prefix}wallpaper_edge_frame_next.png")
    def_frame = os.path.join(out_dir, f"{prefix}wallpaper_edge_frame.png")
    edge_frame.save(next_frame, format="PNG", compress_level=1)
    try:
        shutil.copyfile(next_frame, def_frame)
    except Exception:
        pass

    next_edge = os.path.join(out_dir, f"{prefix}wallpaper_edge_blur_next.png")
    def_edge = os.path.join(out_dir, f"{prefix}wallpaper_edge_blur.png")
    edge_blur.convert("RGB").save(next_edge, format="PNG", compress_level=1)
    try:
        shutil.copyfile(next_edge, def_edge)
    except Exception:
        pass

    return True


def generate_video_blur(video_path, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    next_vid = os.path.join(out_dir, "wallpaper_video_full_blur_next.mp4")
    def_vid = os.path.join(out_dir, "wallpaper_video_full_blur.mp4")
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        video_path,
        "-vf",
        "scale=1720:720:flags=bilinear,gblur=sigma=8,eq=saturation=1.14,drawbox=x=0:y=0:w=iw:h=ih:color=black@0.22:t=fill",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "23",
        "-an",
        next_vid,
    ]
    subprocess.run(
        cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
    )
    shutil.copyfile(next_vid, def_vid)


if __name__ == "__main__":
    src = (
        sys.argv[1]
        if len(sys.argv) > 1
        else os.path.expanduser("~/.config/active-theme/wallpaper")
    )
    if os.path.islink(src):
        src = os.path.realpath(src)
    if not os.path.exists(src):
        src = os.path.expanduser("~/Downloads/1d9e944cffa74efd8ac530539fd7130d.png")

    out = os.path.expanduser("~/.config/quickshell/assets")
    is_video = src.lower().endswith(VIDEO_EXTS)
    img_src = src
    tmp_frame = None

    if is_video:
        os.makedirs("/tmp/merinshell", exist_ok=True)
        tmp_frame = "/tmp/merinshell/wallpaper_frame0.png"
        subprocess.run(
            ["ffmpeg", "-y", "-i", src, "-vframes", "1", tmp_frame],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        img_src = tmp_frame
        generate_video_blur(src, out)

    try:
        # Primary DP-1: 3440x1440 (bar 46 + gaps_out.top 8 + border_size 3 = 57)
        generate_wallpapers(
            img_src,
            out,
            width=3440,
            height=1440,
            top_border=57,
            gaps_out=12,
            radius=24,
            prefix="",
        )
        # Secondary HDMI-A-1: 1920x1080
        generate_wallpapers(
            img_src,
            out,
            width=1920,
            height=1080,
            top_border=57,
            gaps_out=12,
            radius=24,
            prefix="1080_",
        )
    finally:
        if tmp_frame and os.path.exists(tmp_frame):
            os.remove(tmp_frame)

    print("Wallpapers generated successfully.")
