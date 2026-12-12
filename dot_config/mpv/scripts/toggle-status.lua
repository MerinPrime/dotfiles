-- Toggle helpers with explicit ON/OFF OSD feedback for shaders, filters, and enhancements.

local saved_state = nil

local function basename(path)
    return path:match("([^/]+)$") or path
end

local function has_shader(shader_path)
    local shaders = mp.get_property_native("glsl-shaders") or {}
    local target = basename(shader_path)
    for _, item in ipairs(shaders) do
        if item == shader_path or basename(item) == target then
            return true
        end
    end
    return false
end

local function has_active_vf(name_hint)
    local filters = mp.get_property_native("vf") or {}
    for _, f in ipairs(filters) do
        if f.enabled ~= false and (not name_hint or f.name == name_hint) then
            return true
        end
    end
    return false
end

mp.register_script_message("toggle-shader", function(shader_path, label)
    if not shader_path or shader_path == "" then
        return
    end
    mp.commandv("change-list", "glsl-shaders", "toggle", shader_path)
    local state = has_shader(shader_path) and "ON" or "OFF"
    mp.osd_message(string.format("%s: %s", label or basename(shader_path), state))
end)

mp.register_script_message("toggle-vf", function(vf_spec, label, name_hint)
    if not vf_spec or vf_spec == "" then
        return
    end
    mp.commandv("vf", "toggle", vf_spec)
    local state = has_active_vf(name_hint) and "ON" or "OFF"
    mp.osd_message(string.format("%s: %s", label or "Video Filter", state))
end)

mp.register_script_message("toggle-ambient", function(shader_path)
    local path = (shader_path and shader_path ~= "") and shader_path or "~~/shaders/ambient-border.glsl"
    mp.commandv("change-list", "glsl-shaders", "toggle", path)
    local active = has_shader(path)
    mp.set_property_bool("keepaspect", not active)
    mp.osd_message(string.format("Ambient Border: %s", active and "ON" or "OFF"))
end)

mp.register_script_message("toggle-enhancements", function()
    local shaders = mp.get_property_native("glsl-shaders") or {}
    local filters = mp.get_property_native("vf") or {}
    local deband = mp.get_property_bool("deband", false)
    local interp = mp.get_property_bool("interpolation", false)
    local keepaspect = mp.get_property_bool("keepaspect", true)

    local any_active = (#shaders > 0) or (#filters > 0) or deband or interp

    if any_active then
        saved_state = {
            shaders = shaders,
            filters = filters,
            deband = deband,
            interpolation = interp,
            keepaspect = keepaspect,
        }
        mp.commandv("apply-profile", "no-shaders")
        mp.osd_message("All enhancements: OFF")
    elseif saved_state then
        mp.set_property_native("glsl-shaders", saved_state.shaders)
        mp.set_property_native("vf", saved_state.filters)
        mp.set_property_bool("deband", saved_state.deband)
        mp.set_property_bool("interpolation", saved_state.interpolation)
        if saved_state.keepaspect ~= nil then
            mp.set_property_bool("keepaspect", saved_state.keepaspect)
        end
        saved_state = nil
        mp.osd_message("All enhancements: ON")
    else
        mp.osd_message("All enhancements: OFF")
    end
end)
