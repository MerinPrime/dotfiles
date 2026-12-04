pragma Singleton
import QtQuick
import Quickshell.Services.Pipewire
import Quickshell.Bluetooth
import Quickshell.Io

QtObject {
    id: root

    // --- Audio (Pipewire) ---
    readonly property var defaultSink: Pipewire.defaultAudioSink
    readonly property real volume: (defaultSink && defaultSink.audio && !isNaN(defaultSink.audio.volume))
        ? Math.max(0, Math.min(1, defaultSink.audio.volume))
        : 1.0
    readonly property bool muted: Boolean(defaultSink && defaultSink.audio && defaultSink.audio.muted)
    readonly property string speakerName: (defaultSink && (defaultSink.description || defaultSink.nickname || defaultSink.name))
        ? (defaultSink.description || defaultSink.nickname || defaultSink.name)
        : "Audio"

    readonly property var allSinkNodes: {
        const list = [];
        const nodes = Pipewire.nodes.values;
        if (!nodes) return list;
        for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            if (n && n.isSink && !n.isStream && n.audio) {
                list.push(n);
            }
        }
        return list;
    }

    property PwObjectTracker _sinkTracker: PwObjectTracker {
        objects: root.allSinkNodes
    }

    function pickAudioIcon(desc) {
        const d = (desc || "").toLowerCase();
        if (d.indexOf("head") !== -1 || d.indexOf("airpod") !== -1 || d.indexOf("buds") !== -1 || d.indexOf("ear") !== -1) {
            return "audio-headphones-symbolic";
        }
        if (d.indexOf("hdmi") !== -1 || d.indexOf("display") !== -1 || d.indexOf("monitor") !== -1) {
            return "video-display-symbolic";
        }
        return "audio-speakers-symbolic";
    }

    readonly property var speakers: {
        const defId = defaultSink ? defaultSink.id : -1;
        const res = [];
        for (let i = 0; i < allSinkNodes.length; i++) {
            const s = allSinkNodes[i];
            const name = s.description || s.nickname || s.name || "Audio";
            res.push({
                id: s.id,
                name: name,
                isDefault: s.id === defId,
                icon: pickAudioIcon(name),
                node: s
            });
        }
        return res;
    }

    function setAudioVolume(val) {
        const s = defaultSink;
        if (!s || !s.audio) return;
        const clamped = Math.max(0, Math.min(1, val));
        if (clamped > 0 && s.audio.muted) {
            s.audio.muted = false;
        }
        s.audio.volume = clamped;
    }

    function toggleMute() {
        const s = defaultSink;
        if (!s || !s.audio) return;
        s.audio.muted = !s.audio.muted;
    }

    function setDefaultSpeaker(node) {
        if (!node) return;
        Pipewire.preferredDefaultAudioSink = node;
    }

    // --- Bluetooth ---
    readonly property var adapter: Bluetooth.defaultAdapter
    readonly property bool btPowered: Boolean(adapter && adapter.enabled)

    readonly property var btDevices: {
        const list = [];
        const devs = Bluetooth.devices.values;
        if (!devs) return list;
        for (let i = 0; i < devs.length; i++) {
            const d = devs[i];
            if (!d || !d.name || (!d.paired && !d.connected)) continue;
            let bat = -1;
            if (d.batteryAvailable && !isNaN(d.battery)) {
                bat = d.battery <= 1.0 ? Math.round(d.battery * 100) : Math.round(d.battery);
            }
            list.push({
                device: d,
                address: d.address || d.name,
                name: d.name,
                connected: d.connected,
                paired: d.paired,
                icon: d.icon || "bluetooth-symbolic",
                battery: bat
            });
        }
        return list;
    }

    readonly property string btConnectedName: {
        for (let i = 0; i < btDevices.length; i++) {
            if (btDevices[i].connected) return btDevices[i].name;
        }
        return "";
    }

    property Process _btProc: Process {}

    function toggleBluetooth() {
        if (adapter) {
            adapter.enabled = !adapter.enabled;
        } else {
            _btProc.exec([
                "bash", "-c",
                "bluetoothctl show | grep -q 'Powered: yes' && bluetoothctl power off || bluetoothctl power on"
            ]);
        }
    }

    function toggleDeviceConnection(deviceObj) {
        if (!deviceObj) return;
        if (deviceObj.connected) {
            deviceObj.disconnect();
        } else {
            deviceObj.connect();
        }
    }
}
