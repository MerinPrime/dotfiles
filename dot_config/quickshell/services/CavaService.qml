pragma Singleton
import QtQuick
import Quickshell.Io

QtObject {
    id: root

    readonly property int numBars: 25
    readonly property string configPath: "/tmp/merinshell/cava.conf"
    property var heights: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]

    property var _decayBuf: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
    property int _decayStep: 0

    readonly property string _cavaConfig:
        "[general]\nbars = 25\nframerate = 30\n\n" +
        "[input]\nmethod = pulse\nsource = SpotifySink.monitor\n\n" +
        "[output]\nchannels = mono\nmethod = raw\nraw_target = /dev/stdout\ndata_format = ascii\nascii_max_range = 16\nbar_delimiter = 32\n"

    property Process _sinkProc: Process {}
    function ensureSpotifyOnSink() {
        _sinkProc.exec([
            "bash", "-c",
            'pactl list sink-inputs | awk \'/Sink Input #/{id=$3; gsub("#","",id)} /application\\.name = "Spotify"/{system("pactl move-sink-input " id " SpotifySink")}\''
        ]);
    }

    property Timer _sinkRetryTimer: Timer {
        interval: 1000
        repeat: false
        onTriggered: root.ensureSpotifyOnSink()
    }

    property Process _cavaProc: Process {
        command: ["bash", "-c",
            "mkdir -p /tmp/merinshell && printf '%s' \"$1\" > \"$2\" && pkill -9 -f '[c]ava -p /tmp/merinshell/cava.conf' 2>/dev/null || true; exec cava -p \"$2\"",
            "--", root._cavaConfig, root.configPath
        ]
        onRunningChanged: {
            if (running) {
                root.ensureSpotifyOnSink();
                root._sinkRetryTimer.restart();
            }
        }
        stdout: SplitParser {
            onRead: (line) => {
                if (!SpotifyService.isPlaying) return;
                const trimmed = (line || "").trim();
                if (!trimmed) return;
                const raw = trimmed.split(/\s+/);
                if (raw.length < root.numBars) return;
                const out = [];
                for (let i = 0; i < root.numBars; i++) {
                    const v = Number(raw[i]);
                    if (isNaN(v)) return;
                    out.push(v > 0 ? Math.min(15, 2 + Math.round(v * 0.8)) : 0);
                }
                root.heights = out;
                root._decayBuf = out.slice();
            }
        }
    }

    property Timer _decayTimer: Timer {
        interval: 25
        repeat: true
        running: false
        onTriggered: {
            root._decayStep += 1;
            let anyPositive = false;
            const next = [];
            for (let i = 0; i < root.numBars; i++) {
                const v = Math.max(0, root._decayBuf[i] * 0.72 - 0.4);
                root._decayBuf[i] = v;
                if (v > 0.1) anyPositive = true;
                next.push(Math.round(v));
            }
            if (anyPositive && root._decayStep < 16) {
                root.heights = next;
            } else {
                root.heights = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];
                root._decayBuf = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];
                root._decayTimer.stop();
                root._cavaProc.running = false;
            }
        }
    }

    property Connections _spotifyConn: Connections {
        target: SpotifyService
        function onIsPlayingChanged() {
            if (SpotifyService.isPlaying) {
                root._decayTimer.stop();
                root.ensureSpotifyOnSink();
                if (!root._cavaProc.running) {
                    root._cavaProc.running = true;
                }
            } else {
                root._decayStep = 0;
                root._decayTimer.start();
            }
        }
    }

    Component.onCompleted: {
        if (SpotifyService.isPlaying) {
            ensureSpotifyOnSink();
            _cavaProc.running = true;
        }
    }
}
