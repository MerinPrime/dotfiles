import QtQuick
import Quickshell
import Quickshell.Wayland
import "../.."
import "../../services"

PanelWindow {
    id: root

    required property var modelData
    readonly property string connector: modelData ? modelData.name : ""
    readonly property bool is1080: modelData ? (modelData.width <= 1920 && modelData.height <= 1080) : false
    readonly property string prefix: is1080 ? "1080_" : ""

    readonly property bool hasVisibleWindows: Boolean(HyprlandService.monitorVisibility[connector])
    readonly property string activeSlot: WallpaperService.currentSlot
    property bool _blurAnimEnabled: false

    screen: modelData
    visible: HyprlandService.visibilityReady
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    WlrLayershell.namespace: "qs-wallpaper-bg"
    WlrLayershell.layer: WallpaperService.videoMode ? WlrLayer.Bottom : WlrLayer.Background
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

    // Pass through all pointer events
    mask: Region {}

    // Slot properties updated on startup or when generation increments
    property string edgeSrcA: ""
    property string edgeFrameSrcA: ""
    property string fullSrcA: ""
    property bool videoA: false

    property string edgeSrcB: ""
    property string edgeFrameSrcB: ""
    property string fullSrcB: ""
    property bool videoB: false

    function loadInitial() {
        if (!WallpaperService.ready) return;
        const vid = WallpaperService.videoMode;
        const base = "file://" + Theme.assetsDir + "/" + prefix;
        videoA = vid;
        if (vid) {
            edgeSrcA = "";
            fullSrcA = "";
            edgeFrameSrcA = base + "wallpaper_edge_frame.png";
        } else {
            edgeSrcA = base + "wallpaper_edge_blur.png";
            fullSrcA = base + "wallpaper_full_blur.png";
            edgeFrameSrcA = "";
        }
    }

    Connections {
        target: WallpaperService
        function onReadyChanged() {
            if (WallpaperService.ready) root.loadInitial();
        }
        function onWallpaperApplied(targetSlot, isVideo) {
            const base = "file://" + Theme.assetsDir + "/" + root.prefix;
            const bust = "?v=" + WallpaperService.generation;
            if (targetSlot === "a") {
                root.videoA = isVideo;
                if (isVideo) {
                    root.edgeSrcA = "";
                    root.fullSrcA = "";
                    root.edgeFrameSrcA = base + "wallpaper_edge_frame_next.png" + bust;
                } else {
                    root.edgeSrcA = base + "wallpaper_edge_blur_next.png" + bust;
                    root.fullSrcA = base + "wallpaper_full_blur_next.png" + bust;
                    root.edgeFrameSrcA = "";
                }
            } else {
                root.videoB = isVideo;
                if (isVideo) {
                    root.edgeSrcB = "";
                    root.fullSrcB = "";
                    root.edgeFrameSrcB = base + "wallpaper_edge_frame_next.png" + bust;
                } else {
                    root.edgeSrcB = base + "wallpaper_edge_blur_next.png" + bust;
                    root.fullSrcB = base + "wallpaper_full_blur_next.png" + bust;
                    root.edgeFrameSrcB = "";
                }
            }
        }
    }

    Component.onCompleted: {
        loadInitial();
        if (HyprlandService.visibilityReady) {
            Qt.callLater(() => { root._blurAnimEnabled = true; });
        }
    }

    Connections {
        target: HyprlandService
        function onVisibilityReadyChanged() {
            if (HyprlandService.visibilityReady && !root._blurAnimEnabled) {
                Qt.callLater(() => { root._blurAnimEnabled = true; });
            }
        }
    }

    // Slot A
    Item {
        id: slotA
        anchors.fill: parent
        opacity: root.activeSlot === "a" ? 1 : 0
        visible: opacity > 0
        Behavior on opacity {
            NumberAnimation { duration: 800; easing.type: Easing.InOutQuad }
        }

        Image {
            anchors.fill: parent
            source: root.edgeSrcA
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: false
            visible: !root.videoA && source !== ""
        }

        Image {
            anchors.fill: parent
            source: root.edgeFrameSrcA
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: false
            visible: root.videoA && source !== ""
        }

        Rectangle {
            anchors.fill: parent
            color: root.videoA ? Qt.rgba(8 / 255, 8 / 255, 12 / 255, 0.28) : "transparent"
            opacity: root.hasVisibleWindows ? 1 : 0
            Behavior on opacity {
                enabled: root._blurAnimEnabled
                NumberAnimation { duration: 250; easing.type: Easing.InOutQuad }
            }

            Image {
                anchors.fill: parent
                source: root.fullSrcA
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                cache: false
                visible: !root.videoA && source !== ""
            }
        }
    }

    // Slot B
    Item {
        id: slotB
        anchors.fill: parent
        opacity: root.activeSlot === "b" ? 1 : 0
        visible: opacity > 0
        Behavior on opacity {
            NumberAnimation { duration: 800; easing.type: Easing.InOutQuad }
        }

        Image {
            anchors.fill: parent
            source: root.edgeSrcB
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: false
            visible: !root.videoB && source !== ""
        }

        Image {
            anchors.fill: parent
            source: root.edgeFrameSrcB
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: false
            visible: root.videoB && source !== ""
        }

        Rectangle {
            anchors.fill: parent
            color: root.videoB ? Qt.rgba(8 / 255, 8 / 255, 12 / 255, 0.28) : "transparent"
            opacity: root.hasVisibleWindows ? 1 : 0
            Behavior on opacity {
                enabled: root._blurAnimEnabled
                NumberAnimation { duration: 250; easing.type: Easing.InOutQuad }
            }

            Image {
                anchors.fill: parent
                source: root.fullSrcB
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                cache: false
                visible: !root.videoB && source !== ""
            }
        }
    }
}
