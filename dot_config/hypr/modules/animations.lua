-- =========================================================================
--                          Animations Configuration
-- =========================================================================

hl.config({
    animations = {
        enabled = true,
    }
})

hl.curve("md3_decel", {
    type = "bezier",
    points = { { 0.05, 0.7 }, { 0.1, 1 } }
})

hl.curve("md3_accel", {
    type = "bezier",
    points = { { 0.3, 0 }, { 0.8, 0.15 } }
})

hl.curve("linear", {
    type = "bezier",
    points = { { 0, 0 }, { 1, 1 } }
})

hl.curve("macos", {
    type = "bezier",
    points = { { 0.16, 1 }, { 0.3, 1 } }
})

hl.curve("easy", { type = "spring", mass = 1, stiffness = 71.2633, dampening = 15.8273644 })

-- hl.animation({
--     leaf = "windowsIn",
--     enabled = true,
--     speed = 5.5,
--     bezier = "md3_decel",
--     style = "popin 85%"
-- })

-- hl.animation({
--     leaf = "windowsOut",
--     enabled = true,
--     speed = 4,
--     bezier = "md3_accel",
--     style = "popin 85%"
-- })

-- hl.animation({
--     leaf = "windowsMove",
--     enabled = true,
--     speed = 5.5,
--     bezier = "md3_decel"
-- })

hl.animation({
    leaf = "border",
    enabled = true,
    speed = 10,
    bezier = "default"
})

hl.animation({
    leaf = "fade",
    enabled = true,
    speed = 4,
    bezier = "md3_decel"
})

hl.animation({
    leaf = "workspaces",
    enabled = true,
    speed = 5.5,
    bezier = "md3_decel",
    style = "slidefade 15%"
})

hl.animation({
    leaf = "specialWorkspace",
    enabled = true,
    speed = 5.5,
    bezier = "md3_decel",
    style = "slidefadevert 15%"
})

hl.animation({ leaf = "windows", enabled = true, speed = 3, spring = "easy", style = "slide" })

hl.animation({
    leaf = "layersIn",
    enabled = true,
    speed = 2.5,
    bezier = "macos",
    style = "popin 96%"
})

hl.animation({
    leaf = "layersOut",
    enabled = true,
    speed = 1.8,
    bezier = "md3_decel",
    style = "popin 96%"
})

hl.animation({
    leaf = "fadeLayersIn",
    enabled = true,
    speed = 2.5,
    bezier = "macos"
})

hl.animation({
    leaf = "fadeLayersOut",
    enabled = true,
    speed = 1.8,
    bezier = "md3_decel"
})

hl.animation({
    leaf = "fadeDim",
    enabled = true,
    speed = 2.2,
    bezier = "md3_decel"
})
