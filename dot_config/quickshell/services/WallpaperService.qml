pragma Singleton
import QtQuick
import Quickshell.Io
import ".."

QtObject {
    id: root

    readonly property var videoExts: [".mp4", ".webm", ".mkv", ".mov"]
    property string activePath: ""
    property bool videoMode: false
    property string currentSlot: "a"
    property int generation: 0
    property bool isSwitching: false
    property bool ready: false

    signal wallpaperApplied(string targetSlot, bool isVideo)

    function isVideoPath(path) {
        if (!path) return false;
        const lower = path.toLowerCase();
        for (let i = 0; i < videoExts.length; i++) {
            if (lower.endsWith(videoExts[i])) return true;
        }
        return false;
    }

    property Process _resolveProc: Process {
        command: ["bash", "-c", "readlink -f \"$HOME/.config/active-theme/wallpaper\" 2>/dev/null || true"]
        stdout: StdioCollector {
            onStreamFinished: {
                const p = (text || "").trim();
                root.activePath = p;
                root.videoMode = root.isVideoPath(p);
                root.ready = true;
                if (root.videoMode && p.length > 0) {
                    root.startMpvpaper(p, false);
                } else {
                    root.stopMpvpaper();
                }
            }
        }
    }

    property Process _mpvProc: Process {}
    property Process _notifyProc: Process {}

    function startMpvpaper(videoPath, forceRestart) {
        const script =
            'mkdir -p /tmp/merinshell; ' +
            'if [ "$2" != "1" ] && pgrep -x mpvpaper >/dev/null && [ "$(cat /tmp/merinshell/mpvpaper_path 2>/dev/null)" = "$1" ]; then exit 0; fi; ' +
            'printf \'%s\' "$1" > /tmp/merinshell/mpvpaper_path; ' +
            'pkill -x mpvpaper 2>/dev/null || true; ' +
            'sleep 0.05; ' +
            'mpvpaper -f -o "config=no profile=fast vf= glsl-shaders= deband=no interpolation=no no-audio loop-file=inf hwdec=nvdec panscan=1.0" "*" "$1"';
        _mpvProc.exec(["bash", "-c", script, "--", videoPath, forceRestart ? "1" : "0"]);
    }

    function stopMpvpaper() {
        _mpvProc.exec(["pkill", "-x", "mpvpaper"]);
    }

    property string _pendingPath: ""
    property string _pendingSlot: "b"
    property bool _pendingVideo: false

    property Process _applyProc: Process {
        stdout: StdioCollector {
            onStreamFinished: {
                if (root._pendingVideo) {
                    root.startMpvpaper(root._pendingPath, true);
                } else {
                    root.stopMpvpaper();
                }
                root.activePath = root._pendingPath;
                root.videoMode = root._pendingVideo;
                root.currentSlot = root._pendingSlot;
                root.generation += 1;
                root.isSwitching = false;
                root.wallpaperApplied(root._pendingSlot, root._pendingVideo);
                root._notifyProc.exec(["notify-send", "Wallpaper changed", "-i", root._pendingPath]);
            }
        }
        onExited: (code) => {
            if (code !== 0 && root.isSwitching) {
                console.warn("Wallpaper generation failed with code:", code);
                root.isSwitching = false;
            }
        }
    }

    function applyWallpaper(fullPath) {
        if (!fullPath || fullPath.length === 0 || isSwitching) return;
        isSwitching = true;
        _pendingPath = fullPath;
        _pendingSlot = (currentSlot === "a") ? "b" : "a";
        _pendingVideo = isVideoPath(fullPath);
        const script =
            'mkdir -p "$HOME/.config/active-theme" && ln -sfn "$1" "$HOME/.config/active-theme/wallpaper" && ' +
            'python3 "$HOME/.config/quickshell/scripts/generate_wallpapers.py" "$1"';
        _applyProc.exec(["bash", "-c", script, "--", fullPath]);
    }

    Component.onCompleted: {
        _resolveProc.running = true;
    }
}
