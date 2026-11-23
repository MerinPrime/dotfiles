-- =========================================================================
--                          Decorations Configuration
-- =========================================================================

hl.config({
    decoration = {
        active_opacity = 1.0,
        rounding = 24,
        dim_special = 0.6,

        blur = {
            enabled = true,

            size = 4,
            passes = 3,

            xray = false,
            new_optimizations = true,
            popups = false,
            special = true,
        },

        shadow = {
            enabled = false,
        },
    },
})
