-- =========================================================================
--                          Window Rules
-- =========================================================================

-- Picture in Picture (Generic)
hl.window_rule({
    name = "pip-generic",
    float = true,
    match = { class = "^$", title = "^(Picture in picture)$" }
})

-- File Dialogs
hl.window_rule({
    name = "save-file",
    float = true,
    match = { class = "^$", title = "^(Save File)$" }
})

hl.window_rule({
    name = "open-file",
    float = true,
    match = { class = "^$", title = "^(Open File)$" }
})

-- Audio Control
hl.window_rule({
    name = "audio-control",
    float = true,
    workspace = "special:essential",
    match = { class = "^(com.saivert.pwvucontrol)$" }
})


-- Bluetooth Manager (Overskride)
hl.window_rule({
    name = "overskride",
    float = true,
    size = "1000 600",
    workspace = "special:essential",
    match = { class = "^(io.github.kaii_lb.Overskride)$" }
})

-- Portals
hl.window_rule({
    name = "portals",
    float = true,
    match = { class = "^(xdg-desktop-portal-gtk|xdg-desktop-portal-kde|xdg-desktop-portal-hyprland)(.*)$" }
})

-- Polkit Agent
hl.window_rule({
    name = "polkit-agent",
    float = true,
    center = true,
    dim_around = true,
    opacity = 0.8,
    stay_focused = true,
    match = { class = "^(polkit-mate-authentication-agent-1)(.*)$" }
})

-- Steam Updater
hl.window_rule({
    name = "steam-updater",
    float = true,
    match = { class = "^$", title = "^(Steam - Self Updater)$" }
})

-- Nautilus Opacity
hl.window_rule({
    name = "nautilus-opacity",
    opacity = 0.85,
    match = { class = "^(org.gnome.Nautilus)$" }
})

-- Vesktop (Opacity & Scratchpad)
hl.window_rule({
    name = "vesktop-rules",
    opacity = 0.96,
    workspace = "special:messaging silent",
    focus_on_activate = false,
    match = { class = "^(vesktop)$" }
})

-- Telegram (Opacity, Focus & Scratchpad)
hl.window_rule({
    name = "telegram-rules",
    opacity = 0.96,
    workspace = "special:messaging silent",
    focus_on_activate = false,
    match = { class = "^(org.telegram.desktop)$" }
})

hl.window_rule({
    name = "xwayland-popups-noblur",
    no_blur = true,
    match = {
        class = "^$",    -- пустой класс
        title = "^$",    -- пустой заголовок
        xwayland = true, -- только для XWayland окон
        float = true,    -- только плавающие
    }
})

-- Specific Picture-in-Picture
hl.window_rule({
    name = "pip-specific",
    float = true,
    size = "960 540",
    match = { title = "^(Picture-in-Picture)$" }
})

-- Nautilus Previewer (Detailed)
hl.window_rule({
    name = "nautilus-preview",
    float = true,
    center = true,
    no_max_size = true,
    border_size = 0,
    no_shadow = true,
    dim_around = true,
    opacity = 0.95,
    pin = true,
    stay_focused = true,
    match = { class = "^(org.gnome.NautilusPreviewer)$" }
})

hl.window_rule({
    name = "unity-maximize",
    match = {
        class = "^(Unity)$",
    },
    suppress_event = "maximize"
})
hl.window_rule({
    name = "unityhub-maximize",
    match = {
        class = "^(unityhub)$",
    },
    suppress_event = "maximize"
})

hl.window_rule({
    name = "unity-hold-nofocus",
    match = {
        class = "^(Unity)$",
        title = "^(Hold)$",
    },
    no_focus = true
})
hl.window_rule({
    name = "unity-popup-rules",
    match = {
        class = "^(Unity)$",
        title = "^(.*Popup.*)$",
    },
    float = true,
    no_focus = true
})


-- =========================================================================
--                          Layer Rules
-- =========================================================================

hl.layer_rule({
    name = "qs-launcher-rule",
    dim_around = true,
    blur = true,
    ignore_alpha = 0.2,
    match = { namespace = "^qs-launcher$" }
})

hl.layer_rule({
    name = "qs-clipboard-preview-rule",
    no_anim = true,
    blur = true,
    ignore_alpha = 0.2,
    match = { namespace = "^qs-clipboard-preview$" }
})

hl.layer_rule({
    name = "qs-spotify-rule",
    no_anim = true,
    blur = true,
    ignore_alpha = 0.2,
    match = { namespace = "^qs-spotify$" }
})

hl.layer_rule({
    name = "qs-brightness-rule",
    no_anim = true,
    blur = true,
    ignore_alpha = 0.2,
    match = { namespace = "^qs-brightness$" }
})

hl.layer_rule({
    name = "qs-backdrop-rule",
    no_anim = true,
    match = { namespace = "^qs-backdrop$" }
})

hl.layer_rule({
    name = "selection-rule",
    no_anim = true,
    match = { namespace = "selection" }
})

hl.layer_rule({
    name = "hyprsnip-rule",
    animation = "fade",
    match = { namespace = "^hyprsnip" }
})

hl.layer_rule({
    name = "qs-bar-rule",
    no_anim = true,
    blur = true,
    ignore_alpha = 0.2,
    match = { namespace = "^qs-bar$" }
})

hl.layer_rule({
    name = "notifications-rule",
    no_anim = true,
    blur = true,
    ignore_alpha = 0.2,
    match = { namespace = "^(notifications|qs-notifications)$" }
})

hl.layer_rule({
    name = "qs-wallpaper-bg-rule",
    no_anim = true,
    match = { namespace = "^qs-wallpaper-bg$" }
})

hl.layer_rule({
    name = "qs-controlcenter-rule",
    blur = true,
    ignore_alpha = 0.2,
    animation = "fade",
    match = { namespace = "^qs-controlcenter$" }
})

hl.layer_rule({
    name = "qs-obsidian-rule",
    dim_around = true,
    blur = true,
    ignore_alpha = 0.2,
    animation = "fade",
    match = { namespace = "^qs-obsidian$" }
})

