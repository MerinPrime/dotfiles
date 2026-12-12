pragma Singleton
import QtQuick
import Quickshell.Io

QtObject {
    id: root

    property var items: []
    readonly property string cacheDir: "/tmp/merinshell/cliphist"
    readonly property var imageMetaRe: /^\[\[\s*binary data\s+(.+?)\s+([a-zA-Z0-9]+)\s+(\d+x\d+)\s*\]\]$/i

    signal imageDecoded(string itemId, string filePath)

    property var _cachedMap: ({})
    property var _inflight: ({})

    function getCachePath(item) {
        const safeId = String(item.id).replace(/[^a-zA-Z0-9_-]/g, "_");
        const ext = String(item.ext || "png").replace(/[^a-zA-Z0-9]/g, "");
        return cacheDir + "/" + safeId + "." + ext;
    }

    function computeThumbWidth(resolution, height) {
        const hTarget = height || 44;
        if (!resolution) return hTarget;
        const parts = resolution.split("x");
        const w = Number(parts[0]);
        const h = Number(parts[1]);
        if (!w || !h) return hTarget;
        return Math.max(24, Math.min(160, Math.round((hTarget * w) / h)));
    }

    function parseLine(line) {
        const tabIdx = line.indexOf("\t");
        if (tabIdx === -1) return null;
        const id = line.slice(0, tabIdx).trim();
        const rawText = line.slice(tabIdx + 1).trim();
        const text = rawText.replace(/\s+/g, " ");
        const match = text.match(imageMetaRe);
        if (match) {
            return {
                id: id,
                raw: line,
                text: text,
                isImage: true,
                sizeLabel: match[1].trim(),
                format: match[2].toUpperCase(),
                resolution: match[3],
                ext: match[2].toLowerCase()
            };
        }
        return {
            id: id,
            raw: line,
            text: text,
            isImage: false
        };
    }

    property Process _listProc: Process {
        command: ["bash", "-c", "cliphist list | (iconv -f UTF-8 -t UTF-8 -c 2>/dev/null || true)"]
        stdout: StdioCollector {
            onStreamFinished: {
                const lines = (text || "").split("\n");
                const parsed = [];
                for (let i = 0; i < lines.length; i++) {
                    if (!lines[i]) continue;
                    const item = root.parseLine(lines[i]);
                    if (item) parsed.push(item);
                }
                root.items = parsed;
            }
        }
    }

    property Process _scanCacheProc: Process {
        command: ["bash", "-c", "ls -1 " + root.cacheDir + " 2>/dev/null || true"]
        stdout: StdioCollector {
            onStreamFinished: {
                const files = (text || "").split("\n");
                const nextMap = Object.assign({}, root._cachedMap);
                let changed = false;
                for (let i = 0; i < files.length; i++) {
                    const f = files[i].trim();
                    if (!f || f.indexOf(".tmp.") !== -1) continue;
                    const dot = f.lastIndexOf(".");
                    if (dot <= 0) continue;
                    const id = f.slice(0, dot);
                    const fullPath = root.cacheDir + "/" + f;
                    if (nextMap[id] !== fullPath) {
                        nextMap[id] = fullPath;
                        changed = true;
                    }
                }
                if (changed) root._cachedMap = nextMap;
            }
        }
    }

    function refresh() {
        if (!_scanCacheProc.running) {
            _scanCacheProc.running = true;
        }
        if (!_listProc.running) {
            _listProc.running = true;
        }
    }

    property Process _copyProc: Process {}
    function copyItem(id) {
        _copyProc.exec(["bash", "-c", 'cliphist decode "$1" | wl-copy', "--", String(id)]);
    }

    property var _decodeQueue: []
    property bool _decoding: false
    property var _currentDecode: null

    property Process _decodeProc: Process {
        onExited: (code) => {
            const job = root._currentDecode;
            root._currentDecode = null;
            root._decoding = false;
            if (job) {
                delete root._inflight[job.cachePath];
                if (code === 0) {
                    const nextMap = Object.assign({}, root._cachedMap);
                    nextMap[job.itemId] = job.cachePath;
                    root._cachedMap = nextMap;
                    root.imageDecoded(job.itemId, job.cachePath);
                }
            }
            root._pumpDecodeQueue();
        }
    }

    function _pumpDecodeQueue() {
        if (_decoding || _decodeQueue.length === 0) return;
        const job = _decodeQueue.shift();
        _decoding = true;
        _currentDecode = job;
        _decodeProc.exec([
            "bash", "-c",
            'if [ -f "$2" ]; then exit 0; fi; mkdir -p "$1" && tmp="$2.tmp.$$" && { timeout 5s cliphist decode "$3" > "$tmp" && mv -f "$tmp" "$2" || { rm -f "$tmp"; exit 1; }; }',
            "--", cacheDir, job.cachePath, String(job.itemId)
        ]);
    }

    function cachedPathFor(item) {
        if (!item || !item.isImage) return "";
        return _cachedMap[item.id] || "";
    }

    function ensureCachedImage(item) {
        if (!item || !item.isImage) return "";
        if (_cachedMap[item.id]) return _cachedMap[item.id];
        const cp = getCachePath(item);
        if (_inflight[cp]) return "";
        _inflight[cp] = true;
        _decodeQueue.push({ itemId: item.id, cachePath: cp });
        _pumpDecodeQueue();
        return "";
    }

    Component.onCompleted: refresh()
}
