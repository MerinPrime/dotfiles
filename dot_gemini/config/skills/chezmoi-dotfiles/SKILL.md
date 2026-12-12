---
name: chezmoi-dotfiles
description: >-
  Workflow, architecture map, and verification runbook for editing and applying
  user dotfiles via chezmoi (~/.local/share/chezmoi). Use whenever modifying
  Hyprland, Quickshell (qs), Kitty, Fish, Starship, Neovim, mpv,
  Obsidian/Vesktop/qBittorrent themes, or user scripts/systemd units.
---

# Chezmoi Dotfiles Workflow & Architecture

## Core Editing & Apply Rules

1. **Never edit live files in `~/.config/` or `~/.local/` directly.** Always edit the source of truth in `~/.local/share/chezmoi/`.
2. **Chezmoi naming conventions**:
   - `dot_config/` -> `~/.config/`
   - `dot_local/` -> `~/.local/`
   - `dot_gemini/` -> `~/.gemini/`
   - `private_dot_ssh/` -> `~/.ssh/`
   - `executable_*` -> preserves `+x` permission on target
   - `*.tmpl` -> Go template rendered with `.chezmoidata/colors.yml` and `.chezmoidata/data.yml`
3. **Apply targeted files** (fast, avoids overwriting unrelated local state):
   ```bash
   chezmoi apply --force ~/.config/<path/to/file>
   ```
   Use `chezmoi diff` before a broad `chezmoi apply` if unsure what changed.
4. **Commit** changes in `~/.local/share/chezmoi/` with a concise conventional commit (`style(bar): ...`, `feat(ags): ...`, `fix(hypr): ...`). Leave unrelated pre-existing dirty/untracked files untouched unless asked.

## Repository Structure (`~/.local/share/chezmoi/`)

- **`.chezmoidata/`**: `colors.yml`, `data.yml` (shared palette & template variables), `.chezmoiscripts/` (install/setup/theme sync hooks).
- **`dot_config/hypr/`** (Hyprland configured in **Lua** via `hyprland.lua`):
  - `modules/`: `animations.lua`, `autostart.lua` (starts `qs`, `hyprsunset -i`, etc.), `colors.lua.tmpl`, `decorations.lua`, `environment.lua`, `input.lua`, `keybinds.lua`, `monitor.lua`, `variables.lua`, `windowrules.lua` (`qs-bar-rule`, `qs-spotify-rule`, `qs-notifications-rule`, `qs-wallpaper-bg-rule`, `qs-controlcenter-rule`, `qs-launcher-rule`, `qs-obsidian-rule`, `qs-backdrop-rule`).
  - `scripts/`: `executable_qs-reload.sh`, `executable_archive-obsidian-todos.sh`, `executable_startup-brightness.sh`, `executable_volume.sh`, etc.
- **`dot_config/quickshell/`** (Quickshell / QML):
  - Entry: `shell.qml` (mounts `WallpaperBackground`, `Bar`, `SpotifyPopup`, `Backdrop` per screen via `Variants`, plus `Launcher`, `ClipboardPreview`, `Clipboard`, `ControlCenter`, `ObsidianHub`, `NotificationPopups`, and `IpcHandler` target `"shell"`).
  - `Theme.qml.tmpl`: shared theme tokens (`surfaceBar`, `surfaceBarHover`, `surfaceBarPlayingHover`, `surfacePopup`, `borderSubtle`, `borderActive`, `radiusBar: 16`, `fontUi`, `fontMono`, `fontFallback`).
  - `services/`: `ModalService.qml`, `BrightnessService.qml` (`ddcutil` + `hyprsunset`), `NotificationService.qml`, `SpotifyService.qml`, `HyprlandService.qml`, `HardwareService.qml`, `VpnService.qml.tmpl`, `ControlCenterService.qml`, etc.
  - `widget/`: `bar/` (`Bar.qml`, `Workspaces.qml`, `Hardware.qml`, `RightPills.qml`, `NotificationPill.qml`, `Clock.qml`, `PowerPill.qml`), `spotify/SpotifyPopup.qml`, `common/`, `clipboard/`, `controlcenter/`, `launcher/`, `notifications/`, `obsidian/`, `wallpaper/`.
- **Terminal & CLI**: `dot_config/kitty/` (`kitty.conf`, `colors.conf.tmpl`), `dot_config/fish/`, `dot_config/starship.toml.tmpl`, `dot_config/fastfetch/`, `dot_config/btop/`, `dot_config/nvim/`.
- **Apps & Themes**: `dot_config/obsidian/` (`Obsidian Crimson`, `executable_sync-obsidian-theme.sh`), `dot_config/vesktop/themes/`, `dot_config/qBittorrent/themes/`, `dot_config/spicetify/`, `dot_config/mpv/`, `dot_config/mako/`, `dot_config/matugen/`, `dot_config/gtk-3.0/`, `dot_config/gtk-4.0/`, `dot_config/Kvantum/`.
- **System & Binaries**: `dot_config/systemd/user/`, `dot_config/pipewire/`, `dot_config/wireplumber/`, `dot_local/bin/executable_brightness`.

## Reloading Services & Verification

- **Quickshell (`qs`)**:
  ```bash
  ~/.config/hypr/scripts/qs-reload.sh
  ```
  Wait ~1.5–2s after reload before taking screenshots or checking `pgrep -a -f "^qs$"` and `/tmp/qs.log`.
- **Hyprland (Lua config)**: `hyprctl reload && hyprctl configerrors` (if Lua/rules changed); use `hyprctl layers` to debug layer-shell z-order. For runtime config changes on Lua-configured Hyprland, `hyprctl keyword ...` returns `unknown request` — use `hyprctl eval "hl.config({ ... })"`.
- **Display warmth & software dimming**: Use `hyprsunset -i` (started in `autostart.lua`) + `hyprctl hyprsunset temperature|gamma|identity` instead of custom GLSL `screen_shader` files; interpolate with symmetric `NumberAnimation` (`InOutQuad`) + perceptual gamma curve (`15 + 85 * (1 - dim)^1.8`).
- **Visual verification (bar/popups)**:
  Use `hyprctl monitors -j` to compute focused monitor geometry and capture with `grim -g "..." /path/to/preview.png`, then inspect with `read_file`.
- **Quickshell UI & Wayland Layer-Shell Patterns**:
  - **Dark glass aesthetic**: `Theme.surfaceBar` (`0.24`), `Theme.surfaceBarHover` (`rgba(36, 13, 18, 0.28)`), `Theme.surfaceBarPlayingHover` (`0.34`), `2px` borders (`Theme.borderSubtle` -> `Theme.borderActive`), unified `Theme.radiusBar` (`16px`). Keep `Theme.surfaceBarHover` + `Theme.borderActive` when bar capsules expand (rather than switching to neutral gray `Theme.surfacePopup` / `Theme.borderSubtle`).
  - **Expanding bar capsules (no 2-window handoff)**: Never split a bar pill and its downward-expanding menu across two `PanelWindow` surfaces (`qs-bar` + a second `PanelWindow` syncing `margins.right`) — asynchronous Wayland surface commits cause 1-frame handoff blinks and lag/teleporting when sibling pills (`PowerPill`) resize. Instead, keep the capsule inside `Bar.qml`, give `Bar` `implicitHeight: 116` with `exclusiveZone: 48` (`reserved: [0, 48, 0, 0]`), and use `mask: Region { item: barContent; Region { item: rightPills.capsuleItem } }` so areas below `y = 48` stay click-through.
  - **Per-monitor notification expand**: Gate `NotificationPill.isExpanded` on `NotificationService.anchorConnector === connector` so hovering expands only on the active monitor while `_expireAnim` pauses globally.
  - **Hyprland blur vs opacity & capture overlays**: Avoid CSS/opacity animations on blurred layer windows (`ignore_alpha = 0.2` snaps harshly); use `no_anim = true` + `FrameAnimation` spring sizing instead. Keep fullscreen capture overlays like `hyprsnip` on `animation = "fade"` (`match = { namespace = "^hyprsnip" }`).
