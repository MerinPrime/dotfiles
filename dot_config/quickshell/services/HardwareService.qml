pragma Singleton
import QtQuick
import Quickshell.Io

QtObject {
    id: root

    property real cpuUsage: 0.05
    property int cpuTemp: 45

    property real gpuUsage: 0.05
    property int gpuTemp: 40

    property double _lastIdle: 0
    property double _lastTotal: 0

    property Process _cpuProc: Process {
        command: [
            "bash", "-c",
            "head -n 1 /proc/stat; " +
            "for d in /sys/class/hwmon/hwmon*; do " +
            "  n=$(cat \"$d/name\" 2>/dev/null); " +
            "  case \"$n\" in k10temp|coretemp|zenpower|cpu_thermal) " +
            "    t=$(cat \"$d/temp1_input\" 2>/dev/null); [ -n \"$t\" ] && { echo \"T:$t\"; exit 0; } ;; " +
            "  esac; " +
            "done; " +
            "for f in /sys/class/hwmon/hwmon*/temp1_input; do " +
            "  t=$(cat \"$f\" 2>/dev/null); [ -n \"$t\" ] && { echo \"T:$t\"; exit 0; }; " +
            "done"
        ]
        stdout: StdioCollector {
            onStreamFinished: {
                const lines = (text || "").trim().split("\n");
                for (let i = 0; i < lines.length; i++) {
                    const line = lines[i].trim();
                    if (line.indexOf("cpu ") === 0) {
                        const parts = line.split(/\s+/).slice(1).map(Number);
                        if (parts.length >= 4) {
                            const idle = parts[3] + (parts[4] || 0);
                            let total = 0;
                            for (let j = 0; j < parts.length; j++) total += (parts[j] || 0);
                            if (root._lastTotal > 0) {
                                const idleDelta = idle - root._lastIdle;
                                const totalDelta = total - root._lastTotal;
                                if (totalDelta > 0) {
                                    root.cpuUsage = Math.max(0, Math.min(1, 1 - idleDelta / totalDelta));
                                }
                            }
                            root._lastIdle = idle;
                            root._lastTotal = total;
                        }
                    } else if (line.indexOf("T:") === 0) {
                        const v = parseInt(line.slice(2), 10);
                        if (!isNaN(v) && v > 0) {
                            root.cpuTemp = Math.round(v / 1000);
                        }
                    }
                }
            }
        }
    }

    property Process _gpuProc: Process {
        command: [
            "bash", "-c",
            "if command -v nvidia-smi >/dev/null 2>&1; then " +
            "  nvidia-smi --query-gpu=utilization.gpu,temperature.gpu --format=csv,noheader,nounits; " +
            "else " +
            "  for c in /sys/class/drm/card*/device; do " +
            "    if [ -r \"$c/gpu_busy_percent\" ]; then " +
            "      u=$(cat \"$c/gpu_busy_percent\" 2>/dev/null); " +
            "      t=$(cat \"$c\"/hwmon/hwmon*/temp1_input 2>/dev/null | head -n1); " +
            "      echo \"$u,$(( ${t:-0} / 1000 ))\"; exit 0; " +
            "    fi; " +
            "  done; " +
            "fi"
        ]
        stdout: StdioCollector {
            onStreamFinished: {
                const line = (text || "").trim();
                if (!line) return;
                const parts = line.split(",").map(s => s.trim());
                if (parts.length >= 2) {
                    const util = parseFloat(parts[0]);
                    const temp = parseFloat(parts[1]);
                    if (!isNaN(util)) root.gpuUsage = Math.max(0, Math.min(1, util / 100));
                    if (!isNaN(temp) && temp > 0) root.gpuTemp = Math.round(temp);
                }
            }
        }
    }

    function poll() {
        if (!_cpuProc.running) _cpuProc.running = true;
        if (!_gpuProc.running) _gpuProc.running = true;
    }

    property Timer _timer: Timer {
        interval: 1500
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: root.poll()
    }
}
