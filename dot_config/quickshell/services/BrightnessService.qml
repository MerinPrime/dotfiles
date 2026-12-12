pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

QtObject {
    id: root

    property real brightness: 1.0
    property real warmth: 0.0
    property real softwareDim: 0.0
    property bool autoMode: true
    property bool rgbEnabled: true

    property real _currentWarmth: warmth
    property real _currentDim: softwareDim

    Behavior on _currentWarmth {
        NumberAnimation { duration: 280; easing.type: Easing.InOutQuad }
    }
    Behavior on _currentDim {
        NumberAnimation { duration: 280; easing.type: Easing.InOutQuad }
    }

    on_CurrentWarmthChanged: _scheduleSunsetSync()
    on_CurrentDimChanged: _scheduleSunsetSync()

    property var busByConnector: ({})
    property var allBuses: []
    property string defaultBus: "2"
    property bool _initialized: false

    property int _pendingVal: -1
    property bool _inFlight: false
    property var _queueBuses: []
    property int _queuePct: 100

    property int _lastSentTemp: -1
    property int _lastSentGamma: -1
    property bool _sunsetInFlight: false

    property int _lastAutoHwPct: -1
    property bool _lastSentRgbOn: true
    property bool _rgbInFlight: false
    property bool _rgbPending: false

    readonly property string _ddcCachePath: "/tmp/merinshell/ddc_buses"

    function getBusForConnector(connector) {
        if (connector && busByConnector[connector]) {
            return busByConnector[connector];
        }
        return defaultBus;
    }

    property Process _cacheReadProc: Process {
        command: ["bash", "-c", "cat /tmp/merinshell/ddc_buses 2>/dev/null || true"]
        stdout: StdioCollector {
            onStreamFinished: {
                const found = [];
                const map = {};
                const lines = (text || "").trim().split("\n");
                for (let i = 0; i < lines.length; i++) {
                    const parts = lines[i].trim().split(":");
                    if (parts.length === 2 && /^\d+$/.test(parts[1])) {
                        map[parts[0]] = parts[1];
                        if (found.indexOf(parts[1]) === -1) found.push(parts[1]);
                        if (parts[0].indexOf("DP-") === 0) root.defaultBus = parts[1];
                    }
                }
                if (found.length > 0) {
                    root.busByConnector = map;
                    root.allBuses = found;
                    if (root.autoMode) {
                        root.applyAutoSchedule(true);
                    } else {
                        root.refreshBrightness("");
                    }
                } else {
                    root._detectProc.running = true;
                }
            }
        }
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
                if (found.length > 0) {
                    root.allBuses = found;
                    const cacheLines = [];
                    for (const k in map) {
                        cacheLines.push(k + ":" + map[k]);
                    }
                    if (cacheLines.length > 0) {
                        root._cacheWriteProc.exec([
                            "bash", "-c",
                            "mkdir -p /tmp/merinshell && printf '%s\\n' \"$@\" > /tmp/merinshell/ddc_buses",
                            "--"
                        ].concat(cacheLines));
                    }
                }
                if (root.autoMode) {
                    root.applyAutoSchedule(true);
                } else {
                    root.refreshBrightness("");
                }
            }
        }
    }

    property Process _cacheWriteProc: Process {}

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

    function _applyBrightnessInternal(normValue) {
        const clamped = Math.max(0, Math.min(1, normValue));
        const pct = Math.round(clamped * 100);
        brightness = clamped;
        _pendingVal = pct;
        _debounce.restart();
    }

    function setBrightness(normValue, connector) {
        if (autoMode) autoMode = false;
        _applyBrightnessInternal(normValue);
    }

    property Process _sunsetProc: Process {
        onExited: {
            root._sunsetInFlight = false;
            root._scheduleSunsetSync();
        }
    }

    property Process _sunsetStartProc: Process {}

    function _ensureHyprsunset() {
        _sunsetStartProc.exec(["bash", "-c", "pgrep -x hyprsunset >/dev/null || setsid -f hyprsunset -i >/dev/null 2>&1"]);
    }

    function _scheduleSunsetSync() {
        if (_sunsetInFlight) return;

        const targetTemp = _currentWarmth <= 0.005 ? 0 : Math.round(6500 - _currentWarmth * 4000);
        const targetGamma = Math.round(15 + 85 * Math.pow(Math.max(0, 1.0 - _currentDim), 1.8));

        if (targetTemp !== _lastSentTemp) {
            _lastSentTemp = targetTemp;
            _sunsetInFlight = true;
            if (targetTemp === 0) {
                _sunsetProc.exec(["hyprctl", "hyprsunset", "identity"]);
            } else {
                _sunsetProc.exec(["hyprctl", "hyprsunset", "temperature", String(targetTemp)]);
            }
            return;
        }

        if (targetGamma !== _lastSentGamma) {
            _lastSentGamma = targetGamma;
            _sunsetInFlight = true;
            _sunsetProc.exec(["hyprctl", "hyprsunset", "gamma", String(targetGamma)]);
        }
    }

    function setWarmth(normValue) {
        if (autoMode) autoMode = false;
        warmth = Math.max(0, Math.min(1, normValue));
        _scheduleSunsetSync();
    }

    function setSoftwareDim(normValue) {
        if (autoMode) autoMode = false;
        softwareDim = Math.max(0, Math.min(1, normValue));
        _scheduleSunsetSync();
    }

    function resetFilters() {
        if (autoMode) autoMode = false;
        warmth = 0.0;
        softwareDim = 0.0;
        _scheduleSunsetSync();
    }

    // OpenRGB control
    property Process _rgbProc: Process {
        onExited: {
            root._rgbInFlight = false;
            if (root._rgbPending) {
                root._rgbPending = false;
                root._syncRgb(false);
            }
        }
    }

    function _syncRgb(force) {
        if (!force && rgbEnabled === _lastSentRgbOn) {
            return;
        }
        if (_rgbInFlight) {
            _rgbPending = true;
            return;
        }
        _rgbInFlight = true;
        _lastSentRgbOn = rgbEnabled;

        if (!rgbEnabled) {
            _rgbProc.exec(["openrgb", "-c", "000000"]);
        } else {
            _rgbProc.exec(["openrgb", "-p", "Red"]);
        }
    }

    function toggleRgb() {
        rgbEnabled = !rgbEnabled;
        _syncRgb(true);
    }

    // Auto-brightness schedule
    property Timer _autoTimer: Timer {
        interval: 30000
        repeat: true
        running: root.autoMode
        onTriggered: root.applyAutoSchedule(false)
    }

    function _computeAutoSchedule() {
        const now = new Date();
        const m = now.getHours() * 60 + now.getMinutes();

        let hw = 0;
        let gamma = 75;
        let temp = 3700;
        let rgb = 0;

        if (m >= 400 && m < 460) {
            // 06:40 - 07:40
            const t = (m - 400) / 60.0;
            hw = 35.0 * t;
            gamma = 75.0 + 25.0 * t;
            temp = 3700.0 + 2800.0 * t;
            rgb = 80.0 * t;
        } else if (m >= 460 && m < 1200) {
            // 07:40 - 20:00
            hw = 35.0;
            gamma = 100.0;
            temp = 6500.0;
            rgb = 80.0;
        } else if (m >= 1200 && m < 1320) {
            // 20:00 - 22:00
            const t = (m - 1200) / 120.0;
            hw = 35.0 * (1.0 - t);
            gamma = 100.0;
            temp = 6500.0 - 2000.0 * t;
            rgb = 80.0 - 55.0 * t;
        } else if (m >= 1320 && m < 1390) {
            // 22:00 - 23:10
            const t = (m - 1320) / 70.0;
            hw = 0.0;
            gamma = 100.0 - 25.0 * t;
            temp = 4500.0 - 800.0 * t;
            rgb = 25.0 - 15.0 * t;
        } else {
            // 23:10 - 06:40
            hw = 0.0;
            gamma = 75.0;
            temp = 3700.0;
            rgb = 0.0;
        }

        return {
            hwPct: Math.round(hw),
            gammaPct: Math.round(gamma),
            tempK: Math.round(temp),
            rgbPct: Math.round(rgb)
        };
    }

    function applyAutoSchedule(force) {
        if (!autoMode) return;
        const s = _computeAutoSchedule();

        if (force || s.hwPct !== _lastAutoHwPct) {
            _lastAutoHwPct = s.hwPct;
            _applyBrightnessInternal(s.hwPct / 100.0);
        }

        if (force) {
            _lastSentTemp = -1;
            _lastSentGamma = -1;
        }
        warmth = Math.max(0, Math.min(1, (6500 - s.tempK) / 4000.0));
        const normGamma = Math.max(0, Math.min(1, (s.gammaPct - 15) / 85.0));
        softwareDim = Math.max(0, Math.min(1, 1.0 - Math.pow(normGamma, 1.0 / 1.8)));
        _scheduleSunsetSync();
    }

    function toggleAutoMode() {
        autoMode = !autoMode;
        if (autoMode) {
            applyAutoSchedule(true);
        }
    }

    function init(connector) {
        if (_initialized) return;
        _initialized = true;
        _ensureHyprsunset();
        _cacheReadProc.running = true;
    }
}
