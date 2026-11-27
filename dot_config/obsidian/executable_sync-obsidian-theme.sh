#!/usr/bin/env bash
set -euo pipefail

OBS_JSON="$HOME/.config/obsidian/obsidian.json"
SRC_THEME="$HOME/.config/obsidian/Obsidian Crimson"

[ -f "$OBS_JSON" ] || exit 0
[ -d "$SRC_THEME" ] || exit 0

python3 - "$OBS_JSON" "$SRC_THEME" <<'PY'
import json
import os
import pathlib
import shutil
import sys

obs_json = pathlib.Path(sys.argv[1])
src_theme = pathlib.Path(sys.argv[2])

try:
    data = json.loads(obs_json.read_text())
except Exception:
    sys.exit(0)

vaults = data.get("vaults", {})
if not isinstance(vaults, dict):
    sys.exit(0)

for info in vaults.values():
    vpath = info.get("path") if isinstance(info, dict) else None
    if not vpath or not os.path.isdir(vpath):
        continue

    obs_dir = pathlib.Path(vpath) / ".obsidian"
    obs_dir.mkdir(parents=True, exist_ok=True)
    themes_dir = obs_dir / "themes"
    themes_dir.mkdir(parents=True, exist_ok=True)

    target = themes_dir / "Obsidian Crimson"
    if target.is_symlink():
        if target.resolve() != src_theme.resolve():
            target.unlink()
            target.symlink_to(src_theme)
    elif target.exists():
        shutil.rmtree(target)
        target.symlink_to(src_theme)
    else:
        target.symlink_to(src_theme)

    app_file = obs_dir / "appearance.json"
    app_data = {}
    if app_file.exists():
        try:
            app_data = json.loads(app_file.read_text())
        except Exception:
            app_data = {}

    if not app_data.get("cssTheme"):
        app_data["cssTheme"] = "Obsidian Crimson"
        app_data.setdefault("accentColor", "#ff5d62")
        app_data.setdefault("theme", "obsidian")
        app_data.setdefault("textFontFamily", "Geist, sans-serif")
        app_data.setdefault(
            "monospaceFontFamily",
            "Geist Mono, JetBrainsMono Nerd Font, monospace",
        )
        app_file.write_text(json.dumps(app_data, indent=2, ensure_ascii=False) + "\n")
PY
