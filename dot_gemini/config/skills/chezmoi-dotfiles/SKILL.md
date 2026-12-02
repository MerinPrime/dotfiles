---
name: chezmoi-dotfiles
description: >-
  Workflow, architecture map, and verification runbook for editing and applying
  user dotfiles via chezmoi (~/.local/share/chezmoi). Use whenever modifying
  Hyprland, AGS shell, Kitty, Fish, Starship, Neovim, mpv, Obsidian/Vesktop/qBittorrent
  themes, or user scripts/systemd units.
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
  - `modules/`: `animations.lua`, `autostart.lua`, `colors.lua.tmpl`, `decorations.lua`, `environment.lua`, `input.lua`, `keybinds.lua`, `monitor.lua`, `variables.lua`, `windowrules.lua` (includes `ags-bar-rule` blur/ignore_alpha, `notifications-rule`, `ags-wallpaper-bg-rule`, `logout_dialog`).
  - `scripts/`: `executable_ags-reload.sh`, `executable_ags-launch.sh`, `executable_ags-cliphist.sh`, `executable_ags-powermenu.sh`, `executable_archive-obsidian-todos.sh`, `executable_startup-brightness.sh`, `executable_volume.sh`.
- **`dot_config/ags/`** (AGS v2 / Astal / GTK4 + TypeScript + SCSS):
  - Entry: `app.ts` (imports `./scss/style.scss`, mounts `WallpaperBackground`, `Bar`, `Launcher`, `Clipboard`, `SpotifyPopup`, `NotificationPopups`, `PowerMenu`, `ControlCenter`, `ObsidianHub` + backdrops, and handles IPC `requestHandler`).
  - `widget/`: `Bar.tsx`, `Launcher.tsx`, plus subdirectories `bar/` (`Bar.tsx` with empty center slot, `Workspaces.tsx`, `Hardware.tsx`, `RightPills.tsx`, `Clock.tsx`, `PowerPill.tsx`, `ProgressCircle.tsx`), `clipboard/`, `common/`, `controlcenter/`, `launcher/`, `notifications/`, `obsidian/`, `powermenu/`, `spotify/` (standalone Dynamic Island `SpotifyPopup.tsx`), `wallpaper/`.
  - `services/`: `hardware.ts`, `brightness.ts`, `vpn.ts`, `modal.ts`, etc.
  - `scss/`: `_variables.scss` (tokens `$surface-bar`, `$border-subtle`, `$border-active`, `$radius-bar: 16px`, `$font-mono`, `$ease-smooth`), `_bar.scss`, and per-widget partials.
- **Terminal & CLI**: `dot_config/kitty/` (`kitty.conf`, `colors.conf.tmpl`), `dot_config/fish/`, `dot_config/starship.toml.tmpl`, `dot_config/fastfetch/`, `dot_config/btop/`, `dot_config/nvim/`.
- **Apps & Themes**: `dot_config/obsidian/` (`Obsidian Crimson`, `executable_sync-obsidian-theme.sh`), `dot_config/vesktop/themes/`, `dot_config/qBittorrent/themes/`, `dot_config/spicetify/`, `dot_config/mpv/`, `dot_config/mako/`, `dot_config/matugen/`, `dot_config/gtk-3.0/`, `dot_config/gtk-4.0/`, `dot_config/Kvantum/`.
- **System & Binaries**: `dot_config/systemd/user/`, `dot_config/pipewire/`, `dot_config/wireplumber/`, `dot_local/bin/executable_brightness`.

## Reloading Services & Verification

- **AGS shell**:
  ```bash
  ~/.config/hypr/scripts/ags-reload.sh
  ```
  Wait ~1.5–2s after reload before taking screenshots or checking `pgrep -a -f "ags|gjs"`.
- **Hyprland**: `hyprctl reload && hyprctl configerrors` (if Lua/rules changed); use `hyprctl layers` to debug layer-shell z-order.
- **Visual verification (bar/popups)**:
  Use `hyprctl monitors -j` to compute focused monitor geometry and capture with `grim -g "..." /path/to/preview.png`, then inspect with `read_file`.
- **AGS UI conventions**:
  - Dark glass aesthetic (`$surface-bar`), `2px` subtle borders (`$border-subtle` -> `$border-active` + `rgba(36, 13, 18, 0.28)` on hover), unified `$radius-bar` (`16px`) islands, non-Material indicators (e.g. vertical Cairo telemetry bars instead of circular rings), and shared island hover state (`panelHovered`) so grouped pills don't collapse/shift under the cursor.
- **AGS / GTK4 Layer-Shell Pitfalls**:
  - **Smooth scroll**: Attach `Gtk.EventControllerScroll` directly on `<scrolledwindow>` with `propagation_phase: Gtk.PropagationPhase.CAPTURE` and `kinetic_scrolling={false}` (parent window bubble-phase controllers never receive wheel events over `ScrolledWindow`).
  - **Modal focus**: Grab input focus on both `notify::visible` (plus `GLib.idle_add`) and `notify::is-active` (`self.is_active === true`); set `focusable={false}` on `<scrolledwindow>` and list `<button>` items so focus never leaves the input.
  - **Click-blocking backdrops**: Mount `<Backdrop>` before the modal on `Astal.Layer.OVERLAY` and style its window class with `background-color: rgba(0, 0, 0, 0.005)` (fully `transparent` surfaces become click-through on Wayland/GTK4).
  - **Fixed-height thumbnails**: Avoid `Gtk.Picture` for constrained rows (it requests natural image size); use a `<box>` with `Gtk.CssProvider` (`background-image: url("file://...")`, `background-size: cover`, `background-position: center`).
  - **Popup alignment**: `BaseLauncher` (`Launcher`, `Clipboard`) and `ObsidianHub` share `524×430` px dimensions and `TOP` margin `Math.max(100, Math.round((monH - 428) / 2))`.
  - **Dynamic layer switching**: `Gtk4LayerShell.set_layer()` / `win.set_layer()` on mapped `Astal.Window` instances does not reliably update the Wayland layer; bind reactive `layer={createMemo(...)}` on `<window>` (e.g., `OVERLAY` when expanded above a `TOP` backdrop) and verify with `hyprctl layers`.
  - **Hidden-widget refs & `Gtk.Stack`**: `onRealize` does not fire on hidden `Gtk.Stack` pages until first shown—use constructor `$={(self) => ...}` refs. `set_visible_child_full` does not exist in GTK4 (use `set_visible_child_name`).
  - **Hyprland blur vs opacity & capture overlays**: Avoid CSS opacity animations on blurred layer windows (`ignore_alpha = 0.2` snaps harshly); use `no_anim = true` + VSync `add_tick_callback` sizing instead. When `layersIn`/`layersOut` use `popin`, keep fullscreen capture overlays like `hyprsnip` on `animation = "fade"` (`match = { namespace = "^hyprsnip" }`).
  - **External `curl` in services**: Always pass `--connect-timeout` and `--max-time` with per-request temp files and atomic `mv`; unbounded `curl` hangs UI updates when a CDN stalls.
  - **Variable-width text swaps**: Prefer sequential fade-out (`~100ms`) -> swap text + width spring -> fade-in (`~160ms`) over `Gtk.Stack` `CROSSFADE` so different-length strings never overlap.
