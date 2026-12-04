pragma Singleton
import QtQuick
import Quickshell.Io

QtObject {
    id: root

    property real brightness: 1.0
    property var busByConnector: ({})
    property var allBuses: []
    property string defaultBus: "2"
    property bool _initialized: false

    property int _pendingVal: -1
    property bool _inFlight: false
    property var _queueBuses: []
    property int _queuePct: 100

    function getBusForConnector(connector) {
        if (connector && busByConnector[connector]) {
            return busByConnector[connector];
        }
        return defaultBus;
    }

    property Process _detectProc: Process {
        command: ["ddcutil", "detect", "--brief"]
        stdout: StdioCollector {
            onStreamFinished: {
                const found = [];
                const map = {};
                let curBus = "";
                const lines = (text || "").split("\n");
                for (let i = 0; i < lines.length; i++) {
                    const line = lines[i].trim();
                    const busMatch = line.match(/I2C bus:\s+\/dev\/i2c-(\d+)/);
                    if (busMatch) {
                        curBus = busMatch[1];
                        if (found.indexOf(curBus) === -1) found.push(curBus);
                    }
                    const connMatch = line.match(/DRM connector:\s+card\d+-(.+)/);
                    if (connMatch && curBus) {
                        const conn = connMatch[1].trim();
                        map[conn] = curBus;
                        if (conn.indexOf("DP-") === 0) {
                            root.defaultBus = curBus;
                        }
                    }
                }
                root.busByConnector = map;
                if (found.length > 0) root.allBuses = found;
                root.refreshBrightness("");
            }
        }
    }

    property Process _getProc: Process {
        stdout: StdioCollector {
            onStreamFinished: {
                const parts = (text || "").trim().split(/\s+/);
                if (parts.length >= 5) {
                    const cur = parseInt(parts[3], 10);
                    const max = parseInt(parts[4], 10) || 100;
                    if (!isNaN(cur) && max > 0) {
                        root.brightness = Math.max(0, Math.min(1, cur / max));
                    }
                }
            }
        }
    }

    function refreshBrightness(connector) {
        const bus = getBusForConnector(connector);
        _getProc.exec([
            "ddcutil", "--bus", bus, "getvcp", "10", "--brief",
            "--noverify", "--sleep-multiplier", ".05"
        ]);
    }

    property Timer _debounce: Timer {
        interval: 45
        repeat: false
        onTriggered: root._flushPending()
    }

    property Process _setProc: Process {
        onExited: {
            root._runNextBus();
        }
    }

    function _runNextBus() {
        if (_queueBuses.length === 0) {
            _inFlight = false;
            if (_pendingVal >= 0) {
                _flushPending();
            }
            return;
        }
        const nextBus = _queueBuses.shift();
        _setProc.exec([
            "ddcutil", "--bus", nextBus, "setvcp", "10", String(_queuePct),
            "--noverify", "--sleep-multiplier", ".05"
        ]);
    }

    function _flushPending() {
        if (_inFlight || _pendingVal < 0) return;
        _inFlight = true;
        _queuePct = _pendingVal;
        _pendingVal = -1;
        _queueBuses = (allBuses.length > 0) ? allBuses.slice() : [defaultBus];
        _runNextBus();
    }

    function setBrightness(normValue, connector) {
        const clamped = Math.max(0, Math.min(1, normValue));
        const pct = Math.round(clamped * 100);
        brightness = clamped;
        _pendingVal = pct;
        _debounce.restart();
    }

    function init(connector) {
        if (_initialized) return;
        _initialized = true;
        _detectProc.running = true;
    }
}
