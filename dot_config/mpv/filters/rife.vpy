import vapoursynth as vs

core = vs.core
core.std.LoadPlugin("/home/merin/.config/mpv/vs-plugins/librife.so")

MODEL_PATH = "/home/merin/.config/mpv/vs-plugins/models/rife-v4.26_ensembleFalse"

clip = video_in
fps = float(globals().get("container_fps", 30.0) or 30.0)

# Skip already high-FPS content (e.g. 60fps+)
if fps < 58.0:
    orig_format = clip.format

    # Convert to RGBS (32-bit float RGB) required by RIFE
    if orig_format.color_family != vs.RGB:
        clip = core.resize.Bicubic(
            clip,
            format=vs.RGBS,
            matrix_in_s="709",
            range_in_s="limited",
        )
    elif orig_format.id != vs.RGBS:
        clip = core.resize.Bicubic(clip, format=vs.RGBS)

    is_uhd = 1 if (clip.width >= 3840 or clip.height >= 2160) else 0

    clip = core.rife.RIFE(
        clip,
        factor_num=2,
        factor_den=1,
        model_path=MODEL_PATH,
        gpu_id=0,
        gpu_thread=2,
        uhd=is_uhd,
        sc=1,
        skip=0,
    )

    # Convert back to original YUV/RGB format for mpv
    if orig_format.color_family != vs.RGB:
        clip = core.resize.Bicubic(
            clip,
            format=orig_format.id,
            matrix_s="709",
            range_s="limited",
        )
    elif orig_format.id != vs.RGBS:
        clip = core.resize.Bicubic(clip, format=orig_format.id)

clip.set_output()
