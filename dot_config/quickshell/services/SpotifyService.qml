pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Mpris

QtObject {
    id: root

    property string spotifyText: ""
    property string trackTitle: ""
    property string trackArtist: ""
    property string trackAlbum: ""
    property string trackCover: ""
    property bool isPlaying: false
    property real positionSec: 0
    property real lengthSec: 0

    readonly property bool hasTrack: spotifyText.trim().length > 0
    readonly property string displayText: hasTrack ? spotifyText : placeholderText
    readonly property string positionFormatted: formatTime(positionSec)
    readonly property string lengthFormatted: formatTime(lengthSec)
    readonly property real progress: lengthSec > 0 ? Math.min(1, Math.max(0, positionSec / lengthSec)) : 0

    readonly property string prefixPlaying: ""
    readonly property string prefixPaused: ""
    readonly property var placeholders: ["sqwrtick", "ymeret' v odinochestve", ".mxxr1n priime"]
    property string placeholderText: "ymeret' v odinochestve"

    property string _currentArtUrl: ""
    property int _coverReqId: 0
    property bool _coverToggle: false

    readonly property var player: {
        const list = Mpris.players.values;
        if (!list) return null;
        for (let i = 0; i < list.length; i++) {
            const p = list[i];
            if (!p) continue;
            const id = (p.identity || "").toLowerCase();
            const dbus = (p.dbusName || "").toLowerCase();
            const desk = (p.desktopEntry || "").toLowerCase();
            if (id.indexOf("spotify") !== -1 || dbus.indexOf("spotify") !== -1 || desk.indexOf("spotify") !== -1) {
                return p;
            }
        }
        return null;
    }

    function formatTime(totalSec) {
        const rounded = Math.floor(totalSec);
        if (rounded <= 0) return "0:00";
        const m = Math.floor(rounded / 60);
        const s = rounded % 60;
        return m + ":" + (s < 10 ? "0" : "") + s;
    }

    function isAdvertisement(p) {
        if (!p) return false;
        const meta = p.metadata || ({});
        const trackId = String(meta["mpris:trackid"] || "").toLowerCase();
        if (trackId.indexOf("/ad/") !== -1 || trackId.indexOf(":ad:") !== -1) return true;
        const title = (p.trackTitle || "").trim().toLowerCase();
        if (title === "advertisement" || title === "spotify") return true;
        const url = String(meta["xesam:url"] || "").toLowerCase();
        if (url.indexOf("/ad/") !== -1 || url.indexOf(":ad:") !== -1) return true;
        return false;
    }

    function syncFromPlayer() {
        const p = player;
        if (!p || (p.playbackState === MprisPlaybackState.Stopped && !p.trackTitle)) {
            _currentArtUrl = "";
            spotifyText = "";
            trackTitle = "";
            trackArtist = "";
            trackAlbum = "";
            trackCover = "";
            isPlaying = false;
            positionSec = 0;
            lengthSec = 0;
            return;
        }

        const playing = p.isPlaying;
        if (playing !== isPlaying) {
            isPlaying = playing;
            if (playing) {
                routeSpotifySink();
            }
        }

        if (isAdvertisement(p)) {
            spotifyText = "Spotify";
            trackTitle = "Spotify";
            trackArtist = "Advertisement";
            trackAlbum = "";
            trackCover = "";
            _currentArtUrl = "";
            return;
        }

        const artist = (p.trackArtist || "").trim();
        const title = (p.trackTitle || "").trim();
        const album = (p.trackAlbum || "").trim();

        if (artist && title) spotifyText = artist + " - " + title;
        else if (title) spotifyText = title;
        else if (artist) spotifyText = artist;
        else spotifyText = "Spotify";

        trackTitle = title;
        trackArtist = artist;
        trackAlbum = album;
        lengthSec = (p.length && p.length > 0) ? p.length : 0;

        if (typeof p.position === "number" && p.position >= 0) {
            positionSec = p.position;
        }

        const artUrl = p.trackArtUrl || "";
        if (!artUrl) {
            if (_currentArtUrl !== "") {
                _currentArtUrl = "";
                trackCover = "";
            }
            return;
        }
        if (artUrl === _currentArtUrl) return;
        _currentArtUrl = artUrl;
        _coverReqId += 1;
        const reqId = _coverReqId;
        trackCover = "";

        if (artUrl.indexOf("file://") === 0) {
            trackCover = decodeURIComponent(artUrl.slice(7));
            return;
        }

        _coverToggle = !_coverToggle;
        const tmpFile = "/tmp/merinshell/spotify_cover_dl_" + reqId + ".img";
        const cacheFile = "/tmp/merinshell/spotify_cover_" + (_coverToggle ? "1" : "2") + ".img";
        _downloadCover(reqId, artUrl, tmpFile, cacheFile);
    }

    property int _pendingReqId: 0
    property string _pendingCacheFile: ""

    property Process _coverProc: Process {
        onExited: (code) => {
            if (code === 0 && root._pendingReqId === root._coverReqId) {
                root.trackCover = root._pendingCacheFile;
            }
        }
    }

    function _downloadCover(reqId, url, tmpFile, cacheFile) {
        _pendingReqId = reqId;
        _pendingCacheFile = cacheFile;
        const cmd =
            'mkdir -p /tmp/merinshell; rm -f /tmp/merinshell/spotify_cover_dl_*.img; curl -fsSL --connect-timeout 4 --max-time 8 -o "$1" "$3" && mv -f "$1" "$2" || { rm -f "$1"; exit 1; }';
        _coverProc.exec(["bash", "-c", cmd, "--", tmpFile, cacheFile, url]);
    }

    property Process _sinkProc: Process {}
    function routeSpotifySink() {
        _sinkProc.exec([
            "bash", "-c",
            'pactl list sink-inputs | awk \'/Sink Input #/{id=$3} /application\\.name = "Spotify"/{sub("#","",id); system("pactl move-sink-input " id " SpotifySink")}\''
        ]);
    }

    property Process _ctlProc: Process {}
    property Process _placeholderWriteProc: Process {}
    function togglePlaying() {
        if (player) {
            isPlaying = !isPlaying;
            player.togglePlaying();
        } else {
            _ctlProc.exec(["playerctl", "play-pause", "-p", "spotify"]);
        }
    }

    function next() {
        if (player) player.next();
        else _ctlProc.exec(["playerctl", "next", "-p", "spotify"]);
    }

    function previous() {
        if (player) player.previous();
        else _ctlProc.exec(["playerctl", "previous", "-p", "spotify"]);
    }

    function seek(fraction) {
        if (lengthSec <= 0) return;
        const clamped = Math.max(0, Math.min(1, fraction));
        const targetSec = clamped * lengthSec;
        positionSec = targetSec;
        if (player && player.canSeek) {
            player.position = targetSec;
        } else {
            _ctlProc.exec(["playerctl", "position", String(Math.floor(targetSec)), "-p", "spotify"]);
        }
    }

    property Connections _playerConn: Connections {
        target: root.player
        function onTrackTitleChanged() { root.syncFromPlayer(); }
        function onTrackArtistChanged() { root.syncFromPlayer(); }
        function onTrackAlbumChanged() { root.syncFromPlayer(); }
        function onTrackArtUrlChanged() { root.syncFromPlayer(); }
        function onPlaybackStateChanged() { root.syncFromPlayer(); }
        function onIsPlayingChanged() { root.syncFromPlayer(); }
        function onMetadataChanged() { root.syncFromPlayer(); }
        function onLengthChanged() { root.syncFromPlayer(); }
    }

    onPlayerChanged: syncFromPlayer()

    property Timer _posPollTimer: Timer {
        interval: 500
        repeat: true
        running: root.player !== null && root.isPlaying
        onTriggered: {
            if (root.player && typeof root.player.position === "number" && root.player.position >= 0) {
                root.positionSec = root.player.position;
            }
        }
    }

    property Process _placeholderProc: Process {
        command: ["bash", "-c", "cat /tmp/merinshell/music_placeholder 2>/dev/null || true"]
        stdout: StdioCollector {
            onStreamFinished: {
                const t = (text || "").trim();
                if (t.length > 0) {
                    root.placeholderText = t;
                } else {
                    const picked = root.placeholders[Math.floor(Math.random() * root.placeholders.length)];
                    root.placeholderText = picked;
                    root._placeholderWriteProc.exec(["bash", "-c", "mkdir -p /tmp/merinshell && printf '%s\\n' \"$1\" > /tmp/merinshell/music_placeholder", "--", picked]);
                }
            }
        }
    }

    Component.onCompleted: {
        _placeholderProc.running = true;
        syncFromPlayer();
    }
}
