-- =========================================================================
--                                 Keybinds
-- =========================================================================

local home             = os.getenv("HOME")

-- Variables
local terminal         = "kitty"
local filemanager      = "env -u GTK_THEME nautilus --new-window"
local applauncher      = "qs ipc call shell launcher"
local clipbuffer       = "qs ipc call shell clipboard"
local volume           = home .. "/.config/hypr/scripts/volume.sh"

-- Screenshots
local shot_region      = "hyprsnip -c -o " .. home .. "/Pictures/Screenshots -n --animated --stroke-color ff5d62"
local shot_screen      = "hyprsnip -c -o " .. home .. "/Pictures/Screenshots -f -n"

local mainMod          = "SUPER"

-- Application launchers
hl.bind(mainMod .. " + RETURN", hl.dsp.exec_cmd(terminal))
hl.bind(mainMod .. " + E", hl.dsp.exec_cmd(filemanager))
hl.bind(mainMod .. " + Q", hl.dsp.window.close())
hl.bind(mainMod .. " + SHIFT + M", hl.dsp.exec_cmd('loginctl terminate-user ""'))
hl.bind(mainMod .. " + SPACE", hl.dsp.exec_cmd(applauncher))
hl.bind(mainMod .. " + V", hl.dsp.exec_cmd(clipbuffer))
hl.bind(mainMod .. " + N", hl.dsp.exec_cmd("qs ipc call shell obsidian"))
hl.bind(mainMod .. " + F", hl.dsp.window.fullscreen())

hl.bind(mainMod .. " + SHIFT + S", hl.dsp.exec_cmd(shot_region))
hl.bind("Print", hl.dsp.exec_cmd(shot_screen))

-- ======= Volume Control =======
hl.bind("XF86AudioRaiseVolume", hl.dsp.exec_cmd(volume .. " raise"), { repeating = true, locked = true })
hl.bind("XF86AudioLowerVolume", hl.dsp.exec_cmd(volume .. " lower"), { repeating = true, locked = true })
hl.bind("XF86AudioMute", hl.dsp.exec_cmd(volume .. " mute"), { locked = true })

-- ======= Playback Control =======
hl.bind("XF86AudioPlay", hl.dsp.exec_cmd("playerctl play-pause"))
hl.bind("XF86AudioNext", hl.dsp.exec_cmd("playerctl next"))
hl.bind("XF86AudioPrev", hl.dsp.exec_cmd("playerctl previous"))

hl.bind(mainMod .. " + O", hl.dsp.exec_cmd(home .. "/.config/hypr/scripts/qs-reload.sh"))

-- ======= Window Actions =======

-- Move and resize windows with mouse
hl.bind(mainMod .. " + mouse:272", hl.dsp.window.drag(), { mouse = true })
hl.bind(mainMod .. " + mouse:273", hl.dsp.window.resize(), { mouse = true })

-- Floating windows
hl.bind(mainMod .. " + SHIFT + F", hl.dsp.window.float({ action = "toggle" }))

-- Move active window
hl.bind(mainMod .. " + SHIFT + h", hl.dsp.window.move({ direction = "left" }))
hl.bind(mainMod .. " + SHIFT + l", hl.dsp.window.move({ direction = "right" }))
hl.bind(mainMod .. " + SHIFT + k", hl.dsp.window.move({ direction = "up" }))
hl.bind(mainMod .. " + SHIFT + j", hl.dsp.window.move({ direction = "down" }))

-- Move focus
hl.bind(mainMod .. " + h", hl.dsp.focus({ direction = "left" }))
hl.bind(mainMod .. " + l", hl.dsp.focus({ direction = "right" }))
hl.bind(mainMod .. " + k", hl.dsp.focus({ direction = "up" }))
hl.bind(mainMod .. " + j", hl.dsp.focus({ direction = "down" }))

-- =========================================================================
--                         Modal Submap (Launcher / Modals)
-- =========================================================================

-- Active while a keyboard-focused Quickshell modal is focused on its monitor/workspace.
-- Blocks window/focus keybinds (e.g. SUPER+h/j/k/l, SUPER+Q, SUPER+F) while keeping
-- modal toggles, workspace switching, media/volume, screenshots, and reload.
hl.define_submap("modal", function()
    hl.bind(mainMod .. " + SPACE", hl.dsp.exec_cmd(applauncher))
    hl.bind(mainMod .. " + V", hl.dsp.exec_cmd(clipbuffer))
    hl.bind(mainMod .. " + N", hl.dsp.exec_cmd("qs ipc call shell obsidian"))
    hl.bind(mainMod .. " + O", hl.dsp.exec_cmd(home .. "/.config/hypr/scripts/qs-reload.sh"))

    hl.bind(mainMod .. " + SHIFT + S", hl.dsp.exec_cmd(shot_region))
    hl.bind("Print", hl.dsp.exec_cmd(shot_screen))

    hl.bind("XF86AudioRaiseVolume", hl.dsp.exec_cmd(volume .. " raise"), { repeating = true, locked = true })
    hl.bind("XF86AudioLowerVolume", hl.dsp.exec_cmd(volume .. " lower"), { repeating = true, locked = true })
    hl.bind("XF86AudioMute", hl.dsp.exec_cmd(volume .. " mute"), { locked = true })

    hl.bind("XF86AudioPlay", hl.dsp.exec_cmd("playerctl play-pause"))
    hl.bind("XF86AudioNext", hl.dsp.exec_cmd("playerctl next"))
    hl.bind("XF86AudioPrev", hl.dsp.exec_cmd("playerctl previous"))

    for i = 1, 10 do
        local key = tostring(i % 10)
        hl.bind(mainMod .. " + " .. key, hl.dsp.focus({ workspace = i }))
    end
end)

-- =========================================================================
--                         Resizing Submap
-- =========================================================================

-- Activate resizing mode
hl.bind(mainMod .. " + R", hl.dsp.submap("resize"))

hl.define_submap("resize", function()
    hl.bind("l", hl.dsp.window.resize({ x = 15, y = 0, relative = true }), { repeating = true })
    hl.bind("h", hl.dsp.window.resize({ x = -15, y = 0, relative = true }), { repeating = true })
    hl.bind("k", hl.dsp.window.resize({ x = 0, y = -15, relative = true }), { repeating = true })
    hl.bind("j", hl.dsp.window.resize({ x = 0, y = 15, relative = true }), { repeating = true })

    -- Exit submap
    hl.bind("escape", hl.dsp.submap("reset"))
end)

-- Quick resize with keyboard
hl.bind(mainMod .. " + CTRL + SHIFT + l", hl.dsp.window.resize({ x = 15, y = 0, relative = true }))
hl.bind(mainMod .. " + CTRL + SHIFT + h", hl.dsp.window.resize({ x = -15, y = 0, relative = true }))
hl.bind(mainMod .. " + CTRL + SHIFT + k", hl.dsp.window.resize({ x = 0, y = -15, relative = true }))
hl.bind(mainMod .. " + CTRL + SHIFT + j", hl.dsp.window.resize({ x = 0, y = 15, relative = true }))

-- ======= Workspace Actions =======

local function move_window_silent(target_id)
    local win = hl.get_active_window()
    local cur = hl.get_active_workspace()
    if not win or not cur or cur.id == target_id then return end

    local cur_mon = cur.monitor
    local target_ws = hl.get_workspace(target_id)
    local other_mon = (target_ws and target_ws.monitor and cur_mon and target_ws.monitor.id ~= cur_mon.id)
        and target_ws.monitor or nil
    local other_ws = other_mon and other_mon.active_workspace or nil

    local anim_enabled = hl.get_config("animations.enabled")
    local warp_cursor = hl.get_config("cursor.warp_on_change_workspace")

    -- Hyprland 0.57 Lua API lacks movetoworkspacesilent; suppress workspace
    -- animations and cursor warping while moving and restoring focus.
    hl.config({
        animations = { enabled = false },
        cursor = { warp_on_change_workspace = false },
    })

    local ok, err = pcall(function()
        hl.dispatch(hl.dsp.window.move({ workspace = target_id }))
        if other_ws and other_ws.id ~= target_id then
            hl.dispatch(hl.dsp.focus({ workspace = other_ws.id }))
        end
        local now = hl.get_active_workspace()
        if now and now.id ~= cur.id then
            hl.dispatch(hl.dsp.focus({ workspace = cur.id }))
        end
    end)

    hl.config({
        animations = { enabled = anim_enabled },
        cursor = { warp_on_change_workspace = warp_cursor },
    })

    if not ok then error(err) end
end

-- Workspaces 1-10
for i = 1, 10 do
    local key = tostring(i % 10) -- Maps workspace 10 to key 0

    -- Move active window to workspace and switch
    hl.bind(mainMod .. " + CTRL + " .. key, hl.dsp.window.move({ workspace = i }))

    -- Move active window to workspace silently
    hl.bind(mainMod .. " + SHIFT + " .. key, function()
        move_window_silent(i)
    end)

    -- Switch to workspace
    hl.bind(mainMod .. " + " .. key, hl.dsp.focus({ workspace = i }))
end

-- Relative workspace switching
hl.bind(mainMod .. " + CTRL + left", hl.dsp.window.move({ workspace = "e-1" }))
hl.bind(mainMod .. " + CTRL + right", hl.dsp.window.move({ workspace = "e+1" }))

-- Special workspaces (scratchpads)
hl.bind(mainMod .. " + D", hl.dsp.workspace.toggle_special("messaging"))
hl.bind(mainMod .. " + C", hl.dsp.workspace.toggle_special("essential"))

-- ======= Additional Settings =======

hl.config({
    binds = {
        allow_workspace_cycles = true,
        workspace_back_and_forth = true,
        workspace_center_on = true,
        movefocus_cycles_fullscreen = true,
        window_direction_monitor_fallback = true,
    }
})
