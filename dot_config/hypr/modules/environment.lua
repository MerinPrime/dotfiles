-- =========================================================================
--                          Environment Configuration
-- =========================================================================

-- Cursor configuration
hl.env("HYPR_CURSOR_THEME", "Bibata-Modern-Classic")
hl.env("HYPRCURSOR_SIZE", "24")
hl.env("XCURSOR_THEME", "Bibata-Modern-Classic")
hl.env("XCURSOR_SIZE", "24")
hl.env("QT_CURSOR_THEME", "Bibata-Modern-Classic")
hl.env("QT_CURSOR_SIZE", "24")

-- Desktop environment variables
hl.env("XDG_CURRENT_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_TYPE", "wayland")
hl.env("XDG_SESSION_DESKTOP", "Hyprland")

-- Theme and style overrides
-- GTK / Qt theming (let libadwaita + gtk-4.0/gtk.css handle GTK4)
hl.env("QT_STYLE_OVERRIDE", "kvantum")

-- Utility arguments
hl.env("SLURP_ARGS", "-d -b 00000066 -B 00000066 -c 8B0000A6")
hl.env("GDK_WAYLAND_DISABLE", "ext_background_effect_manager_v1")
