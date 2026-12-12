pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io

QtObject {
    id: root

    property var workspaces: [1, 2]
    property int activeWorkspaceId: 1
    property bool isMessagingSpecialOpen: false
    property string focusedMonitorName: ""
    property int focusedMonitorWidth: 1920
    property int focusedMonitorHeight: 1080

    // Map monitor name -> { hasVisibleWindows: bool, specialOpen: bool }
    property var monitorVisibility: ({})
    property bool visibilityReady: false
    // Map monitor name -> active workspace id
    property var monitorActiveWorkspaces: ({})

    signal externalLayerClosed(string namespace)

    function isWorkspaceVisibleOnMonitor(monName, wsId) {
        if (!monName || wsId <= 0) return true;
        const cur = monitorActiveWorkspaces ? monitorActiveWorkspaces[monName] : undefined;
        if (cur === undefined) return true;
        return cur === wsId;
    }

    function syncFromHyprland() {
        const ids = new Set([1, 2]);
        const wsModel = Hyprland.workspaces;
        if (wsModel && wsModel.values) {
            for (let i = 0; i < wsModel.values.length; i++) {
                const w = wsModel.values[i];
                if (w && w.id > 0) {
                    ids.add(w.id);
                }
            }
        }
        workspaces = Array.from(ids).sort((a, b) => a - b);

        if (Hyprland.focusedWorkspace && Hyprland.focusedWorkspace.id > 0) {
            activeWorkspaceId = Hyprland.focusedWorkspace.id;
        }
        if (Hyprland.focusedMonitor) {
            const fm = Hyprland.focusedMonitor;
            if (fm.name) focusedMonitorName = fm.name;
            const sc = (fm.scale && fm.scale > 0) ? fm.scale : 1.0;
            if (fm.width > 0) focusedMonitorWidth = Math.round(fm.width / sc);
            if (fm.height > 0) focusedMonitorHeight = Math.round(fm.height / sc);
        } else if (focusedMonitorName === "" && Quickshell.screens.length > 0) {
            const s = Quickshell.screens[0];
            focusedMonitorName = s.name;
            focusedMonitorWidth = s.width;
            focusedMonitorHeight = s.height;
        }
        const monModel = Hyprland.monitors;
        if (monModel && monModel.values) {
            const wsMap = Object.assign({}, monitorActiveWorkspaces);
            let changed = false;
            for (let i = 0; i < monModel.values.length; i++) {
                const m = monModel.values[i];
                if (m && m.name && m.activeWorkspace && m.activeWorkspace.id > 0) {
                    if (wsMap[m.name] !== m.activeWorkspace.id) {
                        wsMap[m.name] = m.activeWorkspace.id;
                        changed = true;
                    }
                }
            }
            if (changed) monitorActiveWorkspaces = wsMap;
        }
    }

    property Timer _debounce40: Timer {
        interval: 40
        repeat: false
        onTriggered: root.queryState()
    }

    function scheduleQuery() {
        _debounce40.restart();
    }

    property string _monsJson: ""
    property string _clientsJson: ""

    property Process _monsProc: Process {
        command: ["hyprctl", "-j", "monitors"]
        stdout: StdioCollector {
            onStreamFinished: {
                root._monsJson = text;
                root._clientsProc.running = true;
            }
        }
    }

    property Process _clientsProc: Process {
        command: ["hyprctl", "-j", "clients"]
        stdout: StdioCollector {
            onStreamFinished: {
                root._clientsJson = text;
                root.processIpcData();
            }
        }
    }

    function queryState() {
        if (!_monsProc.running && !_clientsProc.running) {
            _monsProc.running = true;
        }
    }

    function processIpcData() {
        try {
            const mons = JSON.parse(_monsJson || "[]");
            const clients = JSON.parse(_clientsJson || "[]");
            let specialMessaging = false;
            const visMap = {};
            const wsMap = Object.assign({}, monitorActiveWorkspaces);

            for (let i = 0; i < mons.length; i++) {
                const m = mons[i];
                if (m.name && m.activeWorkspace && m.activeWorkspace.id > 0) {
                    wsMap[m.name] = m.activeWorkspace.id;
                }
                if (m.focused) {
                    focusedMonitorName = m.name || focusedMonitorName;
                    const sc = (m.scale && m.scale > 0) ? m.scale : 1.0;
                    if (m.width > 0) focusedMonitorWidth = Math.round(m.width / sc);
                    if (m.height > 0) focusedMonitorHeight = Math.round(m.height / sc);
                    if (m.activeWorkspace && m.activeWorkspace.id > 0) {
                        activeWorkspaceId = m.activeWorkspace.id;
                    }
                }
                const specialName = m.specialWorkspace ? m.specialWorkspace.name : "";
                if (specialName === "special:messaging") {
                    specialMessaging = true;
                }

                let hasVisible = false;
                if (specialName && specialName !== "") {
                    hasVisible = true;
                } else {
                    const activeName = m.activeWorkspace ? m.activeWorkspace.name : "";
                    const activeId = m.activeWorkspace ? m.activeWorkspace.id : undefined;
                    for (let j = 0; j < clients.length; j++) {
                        const c = clients[j];
                        if (!c.mapped || c.hidden) continue;
                        if (c.floating && !c.fullscreen) continue;
                        if (c.pinned && c.monitor === m.id) { hasVisible = true; break; }
                        if (specialName && c.workspace && c.workspace.name === specialName) { hasVisible = true; break; }
                        if (activeName && c.workspace && c.workspace.name === activeName) { hasVisible = true; break; }
                        if (activeId !== undefined && c.workspace && c.workspace.id === activeId) { hasVisible = true; break; }
                    }
                }
                if (m.name) {
                    visMap[m.name] = hasVisible;
                }
            }

            isMessagingSpecialOpen = specialMessaging;
            monitorVisibility = visMap;
            monitorActiveWorkspaces = wsMap;
            visibilityReady = true;
        } catch (e) {
            console.warn("HyprlandService IPC parse error:", e);
        }
    }

    function focusWorkspace(wsId) {
        _dispatchProc.exec(["hyprctl", "dispatch", "hl.dsp.focus({ workspace = " + wsId + " })"]);
    }

    function focusWindowAddress(addr) {
        const clean = String(addr || "").trim();
        if (!clean) return;
        const full = clean.startsWith("0x") ? clean : ("0x" + clean);
        _dispatchProc.exec(["hyprctl", "dispatch", 'hl.dsp.focus({ window = "address:' + full + '" })']);
    }

    function toggleMessagingSpecial() {
        _dispatchProc.exec(["hyprctl", "eval", 'hl.dispatch(hl.dsp.workspace.toggle_special("messaging"))']);
    }

    function setSubmap(name) {
        const submapName = name || "reset";
        _submapProc.exec(["hyprctl", "dispatch", 'hl.dsp.submap("' + submapName + '")']);
    }

    property Process _dispatchProc: Process {}
    property Process _submapProc: Process {}

    property Connections _hyprConns: Connections {
        target: Hyprland
        function onFocusedWorkspaceChanged() {
            root.syncFromHyprland();
            root.scheduleQuery();
        }
        function onFocusedMonitorChanged() {
            root.syncFromHyprland();
            root.scheduleQuery();
        }
        function onRawEvent(ev) {
            if (!ev) return;
            const n = ev.name;
            if (n === "workspace" || n === "focusedmon" || n === "createworkspace" || n === "destroyworkspace" || n === "urgent") {
                if (n === "urgent" && ev.data && NotificationService.consumePendingActivation()) {
                    root.focusWindowAddress(ev.data);
                }
                root.syncFromHyprland();
                root.scheduleQuery();
            } else if (n === "openwindow" || n === "closewindow" || n === "movewindow" || n === "changefloatingmode" || n === "fullscreen" || n === "activespecial" || n === "pin" || n === "monitoradded" || n === "monitorremoved") {
                root.scheduleQuery();
            } else if (n === "closelayer") {
                const ns = String(ev.data || "").trim();
                if (ns && !ns.startsWith("qs-") && !ns.startsWith("quickshell")) {
                    root.externalLayerClosed(ns);
                }
            }
        }
    }

    property Connections _wsModelConn: Connections {
        target: Hyprland.workspaces
        function onValuesChanged() {
            root.syncFromHyprland();
        }
    }

    property Timer _initSyncTimer: Timer {
        interval: 250
        repeat: false
        running: true
        onTriggered: {
            Hyprland.refreshWorkspaces();
            root.syncFromHyprland();
            root.queryState();
        }
    }

    Component.onCompleted: {
        syncFromHyprland();
        queryState();
    }
}
