pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Widgets
import "../.."
import "../../services"

PanelWindow {
    id: root

    property bool zoomed: false
    property bool previewOpen: false
    property string activeSlot: "a"
    property string slotASrc: ""
    property string slotBSrc: ""

    property real curW: 320
    property real curH: 180
    property real curMarginBottom: 500
    property real targetW: 320
    property real targetH: 180
    property real targetMarginBottom: 500

    property string _activeItemId: ""
    property var _activeItem: null
    property bool _clipboardOpen: false

    screen: {
        const mons = Quickshell.screens;
        const target = ModalService.modalMonitor || HyprlandService.focusedMonitorName;
        for (let i = 0; i < mons.length; i++) {
            if (mons[i].name === target) return mons[i];
        }
        return mons.length > 0 ? mons[0] : null;
    }

    visible: false
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore

    // Fullscreen transparent surface with empty input mask so Wayland never resizes/repositions on zoom or item switch
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    WlrLayershell.namespace: "qs-clipboard-preview"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    mask: Region {}

    function computePreviewSize(resolution, maxW, maxH, maxScale) {
        if (!resolution) return { width: Math.min(360, maxW), height: Math.min(200, maxH) };
        const parts = resolution.split("x");
        const w = Number(parts[0]);
        const h = Number(parts[1]);
        if (!w || !h) return { width: Math.min(360, maxW), height: Math.min(200, maxH) };
        const scale = Math.min(maxW / w, maxH / h, maxScale);
        return {
            width: Math.max(80, Math.round(w * scale)),
            height: Math.max(60, Math.round(h * scale))
        };
    }

    function getTargetGeometry(item, isZoomed) {
        const monW = (root.screen && root.screen.width > 0) ? root.screen.width : (HyprlandService.focusedMonitorWidth || 2560);
        const monH = (root.screen && root.screen.height > 0) ? root.screen.height : (HyprlandService.focusedMonitorHeight || 1440);
        const topMargin = Math.max(100, Math.round((monH - 428) / 2));

        if (isZoomed) {
            const maxW = Math.max(400, Math.round(monW * 0.8) - 24);
            const maxH = Math.max(300, Math.round(monH * 0.8) - 24);
            const sz = computePreviewSize(item.resolution, maxW, maxH, 2.5);
            const mb = Math.max(24, Math.round((monH - (sz.height + 24)) / 2));
            return { width: sz.width, height: sz.height, marginBottom: mb };
        }
        const maxImgH = Math.max(120, Math.min(230, topMargin - 94));
        const sz = computePreviewSize(item.resolution, 500, maxImgH, 1.5);
        const mb = monH - topMargin + 10;
        return { width: sz.width, height: sz.height, marginBottom: mb };
    }

    readonly property bool _animSize:
        Math.abs(targetW - curW) >= 0.75 ||
        Math.abs(targetH - curH) >= 0.75 ||
        Math.abs(targetMarginBottom - curMarginBottom) >= 0.75

    FrameAnimation {
        running: root.visible && root.previewOpen && root._animSize
        onTriggered: {
            const dt = Math.min(0.05, Math.max(0.001, frameTime));
            const k = 1 - Math.exp(-dt * 18.0);
            root.curW += (root.targetW - root.curW) * k;
            root.curH += (root.targetH - root.curH) * k;
            root.curMarginBottom += (root.targetMarginBottom - root.curMarginBottom) * k;
            if (!root._animSize) {
                root.curW = root.targetW;
                root.curH = root.targetH;
                root.curMarginBottom = root.targetMarginBottom;
            }
        }
    }

    Timer {
        id: hideTimer
        interval: 250
        repeat: false
        onTriggered: {
            if (!root.previewOpen) root.visible = false;
        }
    }

    Timer {
        id: openTimer
        interval: 16
        repeat: false
        onTriggered: {
            if (root._activeItemId !== "") root.previewOpen = true;
        }
    }

    function setZoom(z) {
        if (zoomed === z) return;
        zoomed = z;
        if (_activeItem && _activeItem.isImage && _clipboardOpen) {
            const g = getTargetGeometry(_activeItem, zoomed);
            targetW = g.width;
            targetH = g.height;
            targetMarginBottom = g.marginBottom;
            if (!visible || !previewOpen) {
                curW = g.width;
                curH = g.height;
                curMarginBottom = g.marginBottom;
            }
        }
    }

    function toggleZoom() {
        setZoom(!zoomed);
    }

    function showWithPath(item, path, isItemChanged) {
        if (_activeItemId !== String(item.id)) return;
        const g = getTargetGeometry(item, zoomed);
        const url = "file://" + path;

        if (!visible || !previewOpen) {
            curW = g.width;
            curH = g.height;
            curMarginBottom = g.marginBottom;
            targetW = g.width;
            targetH = g.height;
            targetMarginBottom = g.marginBottom;
            if (activeSlot === "a") slotASrc = url;
            else slotBSrc = url;
            if (!visible) {
                previewOpen = false;
                visible = true;
                openTimer.restart();
            } else if (!openTimer.running && !previewOpen) {
                openTimer.restart();
            }
        } else {
            targetW = g.width;
            targetH = g.height;
            targetMarginBottom = g.marginBottom;
            if (isItemChanged) {
                const nextSlot = activeSlot === "a" ? "b" : "a";
                if (nextSlot === "a") slotASrc = url;
                else slotBSrc = url;
                activeSlot = nextSlot;
            }
        }
    }

    function updatePreview(item, clipboardOpen) {
        _clipboardOpen = clipboardOpen;
        if (!clipboardOpen || !item || !item.isImage) {
            _activeItemId = "";
            _activeItem = null;
            zoomed = false;
            openTimer.stop();
            previewOpen = false;
            if (visible && !hideTimer.running) hideTimer.restart();
            return;
        }

        const nextId = String(item.id);
        const isItemChanged = _activeItemId !== nextId;
        _activeItemId = nextId;
        _activeItem = item;
        hideTimer.stop();

        const cached = ClipboardService.cachedPathFor(item);
        if (cached) {
            showWithPath(item, cached, isItemChanged);
        } else {
            ClipboardService.ensureCachedImage(item);
        }
    }

    Connections {
        target: ClipboardService
        function onImageDecoded(decodedId, filePath) {
            if (root._activeItem && String(decodedId) === root._activeItemId && root._clipboardOpen) {
                root.showWithPath(root._activeItem, filePath, true);
            }
        }
    }

    Rectangle {
        id: card
        readonly property int monW: (root.screen && root.screen.width > 0) ? root.screen.width : (HyprlandService.focusedMonitorWidth || 2560)
        readonly property int monH: (root.screen && root.screen.height > 0) ? root.screen.height : (HyprlandService.focusedMonitorHeight || 1440)
        width: Math.round(root.curW) + 24
        height: Math.round(root.curH) + 24
        x: Math.round((monW - width) / 2)
        y: Math.round(monH - root.curMarginBottom - height)
        radius: Theme.radiusPopup
        color: Theme.surfacePopup
        border.width: 2
        border.color: root.zoomed ? Theme.rgba(Theme.accentActive, 0.45) : Theme.borderSubtle

        opacity: root.previewOpen ? 1 : 0
        scale: root.previewOpen ? 1.0 : 0.94
        transform: Translate {
            y: root.previewOpen ? 0 : 28
            Behavior on y { NumberAnimation { duration: 240; easing.type: Easing.OutCubic } }
        }
        Behavior on opacity { NumberAnimation { duration: 200; easing.type: Easing.OutCubic } }
        Behavior on scale { NumberAnimation { duration: 240; easing.type: Easing.OutCubic } }
        Behavior on border.color { ColorAnimation { duration: 200; easing.type: Easing.OutCubic } }

        ClippingRectangle {
            id: imgWrap
            anchors.fill: parent
            anchors.margins: 12 // 2px border + 10px padding
            radius: 10
            color: "transparent"

            Image {
                id: imgA
                anchors.fill: parent
                source: root.slotASrc
                sourceSize: Qt.size(2048, 1536)
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                smooth: true
                opacity: root.activeSlot === "a" ? 1 : 0
                visible: opacity > 0.01
                Behavior on opacity { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
            }

            Image {
                id: imgB
                anchors.fill: parent
                source: root.slotBSrc
                sourceSize: Qt.size(2048, 1536)
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                smooth: true
                opacity: root.activeSlot === "b" ? 1 : 0
                visible: opacity > 0.01
                Behavior on opacity { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
            }
        }
    }
}
