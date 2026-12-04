pragma Singleton
import QtQuick
import Quickshell

QtObject {
    // Fonts (from _variables.scss)
    readonly property string fontUi: "Geist"
    readonly property string fontMono: "Geist Mono"
    readonly property string fontFallback: "JetBrainsMono Nerd Font"

    // Colors (from _colors.scss & _variables.scss)
    readonly property color surfaceBar: Qt.rgba(14 / 255, 14 / 255, 17 / 255, 0.24)
    readonly property color surfaceBarHover: Qt.rgba(36 / 255, 13 / 255, 18 / 255, 0.28)
    readonly property color surfaceBarPlayingHover: Qt.rgba(36 / 255, 13 / 255, 18 / 255, 0.34)
    readonly property color surfacePopup: Qt.rgba(14 / 255, 14 / 255, 17 / 255, 0.52)
    readonly property color surfaceSpotifyExpandedPlaying: Qt.rgba(24 / 255, 13 / 255, 17 / 255, 0.62)
    readonly property color surfaceControl: Qt.rgba(1, 1, 1, 0.05)
    readonly property color surfaceControlHover: Qt.rgba(1, 1, 1, 0.10)

    readonly property color borderSubtle: Qt.rgba(1, 1, 1, 0.025)
    readonly property color borderControl: Qt.rgba(1, 1, 1, 0.045)
    readonly property color borderActive: Qt.rgba(1, 70 / 255, 90 / 255, 0.065)

    readonly property color textMain: "#dfd1d4"
    readonly property color textMuted: "#cccccc"
    readonly property color accentActive: "#ff5d62"
    readonly property color spotifyColor: "#f08589"
    readonly property color cavaColor: Qt.rgba(196 / 255, 67 / 255, 86 / 255, 0.36)
    readonly property color cavaAmbientColor: Qt.rgba(196 / 255, 67 / 255, 86 / 255, 0.22)
    readonly property color meterFill: Qt.rgba(180 / 255, 62 / 255, 78 / 255, 0.45)
    readonly property color meterFillHigh: Qt.rgba(210 / 255, 72 / 255, 90 / 255, 0.62)
    readonly property color meterTrack: Qt.rgba(1, 1, 1, 0.06)

    // Radii (from _variables.scss)
    readonly property int radiusBar: 16
    readonly property int radiusPopup: 20
    readonly property int radiusControl: 14

    // Paths
    readonly property string homeDir: Quickshell.env("HOME") || "/tmp"
    readonly property string configDir: homeDir + "/.config/quickshell"
    readonly property string assetsDir: configDir + "/assets"
    readonly property string iconsDir: assetsDir + "/icons"

    function rgba(hexOrColor, alpha) {
        const c = Qt.color(hexOrColor);
        return Qt.rgba(c.r, c.g, c.b, alpha);
    }
}
