pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

QtObject {
    id: root

    property var apps: []
    property var usageMap: ({})

    readonly property var popularApps: ["zen", "telegram", "vesktop", "spotify", "steam", "files"]
    readonly property var ignoredPatterns: ["wine-extension", "url-handler", "-open.desktop", "bwrap"]
    readonly property string usageFile: (Quickshell.env("HOME") || "/tmp") + "/.local/share/quickshell/app-usage.json"

    property FileView _usageView: FileView {
        path: root.usageFile
        blockLoading: false
        onLoaded: {
            try {
                const parsed = JSON.parse(text() || "{}");
                if (parsed && typeof parsed === "object") {
                    root.usageMap = parsed;
                    root.refresh();
                }
            } catch (e) {}
        }
    }

    property Process _saveProc: Process {}

    function getUsage(appId) {
        const entry = usageMap[appId];
        return entry ? (entry.count || 0) : 0;
    }

    function recordLaunch(appId) {
        if (!appId || appId.indexOf("calculator-result-") === 0) return;
        const nextMap = Object.assign({}, usageMap);
        const prev = nextMap[appId];
        nextMap[appId] = {
            count: (prev ? prev.count : 0) + 1,
            lastUsed: Date.now()
        };
        usageMap = nextMap;
        const json = JSON.stringify(nextMap);
        _saveProc.exec([
            "bash", "-c",
            "mkdir -p \"$(dirname \"$1\")\" && printf '%s' \"$2\" > \"$1\"",
            "--", usageFile, json
        ]);
        refresh();
    }

    function launchEntry(entry) {
        if (!entry) return;
        if (typeof entry.customLaunch === "function") {
            entry.customLaunch();
        } else if (entry._desktopEntry) {
            entry._desktopEntry.execute();
        }
    }

    function refresh() {
        const raw = DesktopEntries.applications.values;
        if (!raw) return;
        const res = [];
        const seen = {};

        for (let i = 0; i < raw.length; i++) {
            const item = raw[i];
            if (!item || item.noDisplay) continue;
            const name = item.name || "";
            if (!name || seen[name]) continue;
            const idLower = (item.id || "").toLowerCase();
            let ignored = false;
            for (let p = 0; p < ignoredPatterns.length; p++) {
                if (idLower.indexOf(ignoredPatterns[p]) !== -1) {
                    ignored = true;
                    break;
                }
            }
            if (ignored) continue;
            seen[name] = true;
            res.push({
                id: item.id || name,
                name: name,
                description: (item.comment || item.genericName || "").trim(),
                icon: item.icon || "application-x-executable",
                _desktopEntry: item
            });
        }

        res.sort((a, b) => {
            const aU = usageMap[a.id] ? usageMap[a.id].count : 0;
            const bU = usageMap[b.id] ? usageMap[b.id].count : 0;
            if (bU !== aU) return bU - aU;
            if (aU > 0 && bU > 0) {
                const aL = usageMap[a.id].lastUsed || 0;
                const bL = usageMap[b.id].lastUsed || 0;
                if (bL !== aL) return bL - aL;
            }
            const aLow = a.name.toLowerCase();
            const bLow = b.name.toLowerCase();
            let aPop = -1, bPop = -1;
            for (let p = 0; p < popularApps.length; p++) {
                if (aPop === -1 && aLow.indexOf(popularApps[p]) !== -1) aPop = p;
                if (bPop === -1 && bLow.indexOf(popularApps[p]) !== -1) bPop = p;
            }
            if (aPop !== -1 && bPop !== -1) return aPop - bPop;
            if (aPop !== -1) return -1;
            if (bPop !== -1) return 1;
            return a.name.localeCompare(b.name);
        });

        apps = res;
    }

    property Connections _deConn: Connections {
        target: DesktopEntries.applications
        function onValuesChanged() { root.refresh(); }
    }

    property Timer _initTimer: Timer {
        interval: 150
        running: true
        repeat: false
        onTriggered: root.refresh()
    }

    Component.onCompleted: refresh()
}
