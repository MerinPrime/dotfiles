-- =========================================================================
--                          Environment Configuration
-- =========================================================================

-- Cursor configuration
hl.env("HYPRCURSOR_THEME", "Bibata-Modern-Classic")
hl.env("HYPRCURSOR_SIZE", "24")
hl.env("XCURSOR_THEME", "Bibata-Modern-Classic")
hl.env("XCURSOR_SIZE", "24")

-- Desktop environment variables
hl.env("XDG_CURRENT_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_TYPE", "wayland")
hl.env("XDG_SESSION_DESKTOP", "Hyprland")

-- Theme and style overrides
-- GTK / Qt theming (let libadwaita + gtk-4.0/gtk.css handle GTK4)
hl.env("QT_STYLE_OVERRIDE", "kvantum")
hl.env("QT_QPA_PLATFORMTHEME", "xdgdesktopportal")

-- Utility arguments
hl.env("GDK_WAYLAND_DISABLE", "ext_background_effect_manager_v1")
