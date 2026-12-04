pragma ComponentBehavior: Bound
import QtQuick
import Qt5Compat.GraphicalEffects
import Quickshell
import Quickshell.Wayland
import "../.."
import "../../services"
import "../common"

PanelWindow {
    id: root

    required property var modelData
    readonly property string connector: modelData ? modelData.name : ""
    readonly property bool isExpanded: ModalService.spotifyExpandedMonitor === connector

    readonly property int collapsedH: 34
    readonly property int minCollapsedW: 64
    readonly property int maxCollapsedW: 420
    readonly property int expandedW: 372
    readonly property int fallbackExpandedH: 172

    screen: modelData
    visible: true
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    margins.top: 10

    anchors {
        top: true
    }

    WlrLayershell.namespace: "qs-spotify"
    WlrLayershell.layer: isExpanded ? WlrLayer.Overlay : WlrLayer.Top
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

    // Dynamic sizing + spring physics
    property real morphPos: 0
    property real morphVel: 0
    property real morphTarget: isExpanded ? 1 : 0

    property real pillWPos: 200
    property real pillWVel: 0
    property real pillWTarget: measureCollapsedW()

    property real expandedH: fallbackExpandedH
    property bool isIslandHovered: false

    // Text fade swap state
    property string displayedCompactText: SpotifyService.displayText
    property string _lastCompactTrackKey: ""
    property bool compactFading: false

    property string displayedTitle: SpotifyService.trackTitle
    property string displayedArtist: SpotifyService.trackArtist
    property string displayedAlbum: SpotifyService.trackAlbum
    property string _lastInfoKey: ""
    property bool infoFading: false

    function measureCollapsedW() {
        const textW = compactMetrics.implicitWidth;
        const iconW = compactIcon.implicitWidth > 0 ? compactIcon.implicitWidth : 14;
        const iconPart = SpotifyService.hasTrack ? (iconW + 8) : 0; // icon + 8px spacing
        const total = textW + iconPart;
        if (total > 0) {
            return Math.max(minCollapsedW, Math.min(maxCollapsedW, Math.round(total + 34)));
        }
        return 200;
    }

    function measureExpandedH() {
        const h = expandedCol.implicitHeight + 24; // 14px top + 10px bottom padding
        if (h > 0) return Math.max(152, Math.min(220, Math.round(h)));
        return fallbackExpandedH;
    }

    Text {
        id: compactMetrics
        visible: false
        text: root.displayedCompactText
        font.family: Theme.fontMono
        font.pixelSize: 13
        font.weight: Font.DemiBold
    }

    // Hover leave timer (500ms on leave, 2200ms grace on IPC open)
    Timer {
        id: hoverLeaveTimer
        interval: 500
        repeat: false
        onTriggered: {
            if (root.isExpanded && !root.isIslandHovered) {
                ModalService.collapseSpotify();
            }
        }
    }

    Timer {
        id: compactFadeTimer
        interval: 110
        repeat: false
        onTriggered: {
            root.displayedCompactText = SpotifyService.displayText;
            root.pillWTarget = root.measureCollapsedW();
            root.compactFading = false;
        }
    }

    Timer {
        id: infoFadeTimer
        interval: 110
        repeat: false
        onTriggered: {
            root.displayedTitle = SpotifyService.trackTitle;
            root.displayedArtist = SpotifyService.trackArtist;
            root.displayedAlbum = SpotifyService.trackAlbum;
            Qt.callLater(() => {
                root.expandedH = root.measureExpandedH();
            });
            root.infoFading = false;
        }
    }

    Connections {
        target: SpotifyService
        function onDisplayTextChanged() {
            const next = SpotifyService.displayText;
            const trackKey = SpotifyService.hasTrack
                ? (SpotifyService.trackArtist + "\n" + SpotifyService.trackTitle)
                : ("placeholder:" + next);
            if (root._lastCompactTrackKey === "" || trackKey === root._lastCompactTrackKey) {
                root._lastCompactTrackKey = trackKey;
                root.displayedCompactText = next;
                root.pillWTarget = root.measureCollapsedW();
                return;
            }
            root._lastCompactTrackKey = trackKey;
            root.compactFading = true;
            compactFadeTimer.restart();
        }
        function onTrackTitleChanged() { root.scheduleInfoSwap(); }
        function onTrackArtistChanged() { root.scheduleInfoSwap(); }
        function onTrackAlbumChanged() { root.scheduleInfoSwap(); }
        function onIsPlayingChanged() { root.pillWTarget = root.measureCollapsedW(); }
        function onHasTrackChanged() {
            root.pillWTarget = root.measureCollapsedW();
            if (!SpotifyService.hasTrack && root.isExpanded) {
                ModalService.collapseSpotify();
            }
        }
    }

    function scheduleInfoSwap() {
        const key = SpotifyService.trackTitle + "\n" + SpotifyService.trackArtist + "\n" + SpotifyService.trackAlbum;
        if (_lastInfoKey === "") {
            _lastInfoKey = key;
            displayedTitle = SpotifyService.trackTitle;
            displayedArtist = SpotifyService.trackArtist;
            displayedAlbum = SpotifyService.trackAlbum;
            Qt.callLater(() => { expandedH = measureExpandedH(); });
            return;
        }
        if (key === _lastInfoKey) return;
        _lastInfoKey = key;
        infoFading = true;
        infoFadeTimer.restart();
    }

    onIsExpandedChanged: {
        if (isExpanded) {
            expandedH = measureExpandedH();
            morphTarget = 1;
            if (!isIslandHovered) {
                hoverLeaveTimer.interval = 2200;
                hoverLeaveTimer.restart();
            }
        } else {
            hoverLeaveTimer.stop();
            morphTarget = 0;
        }
    }

    readonly property bool needsSpring:
        Math.abs(morphTarget - morphPos) >= 0.001 || Math.abs(morphVel) >= 0.005 ||
        Math.abs(pillWTarget - pillWPos) >= 0.5 || Math.abs(pillWVel) >= 2

    FrameAnimation {
        running: root.needsSpring
        onTriggered: {
            const dt = Math.min(0.05, Math.max(0.001, frameTime));
            const expanding = root.morphTarget > 0.5;
            const mStiff = expanding ? 265 : 340;
            const mDamp = expanding ? 23.5 : 32;
            const mForce = (root.morphTarget - root.morphPos) * mStiff;
            root.morphVel += (mForce - root.morphVel * mDamp) * dt;
            root.morphPos += root.morphVel * dt;

            const wForce = (root.pillWTarget - root.pillWPos) * 240;
            root.pillWVel += (wForce - root.pillWVel * 27) * dt;
            root.pillWPos += root.pillWVel * dt;

            if (Math.abs(root.morphTarget - root.morphPos) < 0.001 && Math.abs(root.morphVel) < 0.005) {
                root.morphPos = root.morphTarget;
                root.morphVel = 0;
            }
            if (Math.abs(root.pillWTarget - root.pillWPos) < 0.5 && Math.abs(root.pillWVel) < 2) {
                root.pillWPos = root.pillWTarget;
                root.pillWVel = 0;
            }
        }
    }

    readonly property real clampedM: Math.max(0, Math.min(1.06, morphPos))
    readonly property int curW: Math.max(minCollapsedW, Math.round(pillWPos + (expandedW - pillWPos) * clampedM))
    readonly property int curH: Math.max(collapsedH, Math.round(collapsedH + (expandedH - collapsedH) * clampedM))

    // Keep Wayland surface fixed-size forever and clip input to `island` so compositor never resizes on expand/collapse
    implicitWidth: Math.max(maxCollapsedW, expandedW) + 8
    implicitHeight: 228
    mask: Region {
        item: island
    }

    Component.onCompleted: {
        // Touch CavaService singleton so it initializes
        const _ = CavaService.numBars;
        pillWTarget = measureCollapsedW();
        pillWPos = pillWTarget;
        expandedH = measureExpandedH();
    }

    Rectangle {
        id: island
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.top
        width: root.curW + 4
        height: root.curH + 4
        clip: true
        radius: Math.round(Theme.radiusBar + (24 - Theme.radiusBar) * Math.min(1, Math.max(0, root.clampedM)))
        border.width: 2
        color: {
            if (root.isExpanded) {
                return SpotifyService.isPlaying ? Theme.surfaceSpotifyExpandedPlaying : Theme.surfacePopup;
            }
            if (SpotifyService.isPlaying) {
                return root.isIslandHovered ? Theme.surfaceBarPlayingHover : Theme.surfaceBarHover;
            }
            return root.isIslandHovered ? Theme.surfaceBarHover : Theme.surfaceBar;
        }
        border.color: {
            if (root.isExpanded) {
                return SpotifyService.isPlaying ? Theme.borderActive : Theme.borderSubtle;
            }
            if (SpotifyService.isPlaying || root.isIslandHovered) return Theme.borderActive;
            return Theme.borderSubtle;
        }

        Behavior on color { ColorAnimation { duration: 350; easing.type: Easing.OutCubic } }
        Behavior on border.color { ColorAnimation { duration: 350; easing.type: Easing.OutCubic } }

        HoverHandler {
            onHoveredChanged: {
                root.isIslandHovered = hovered;
                if (hovered) {
                    hoverLeaveTimer.stop();
                } else if (root.isExpanded) {
                    hoverLeaveTimer.interval = 500;
                    hoverLeaveTimer.restart();
                }
            }
        }

        // --- Collapsed Pill ---
        Item {
            id: compactBox
            anchors.fill: parent
            anchors.margins: 2
            readonly property real compactOp: Math.max(0, Math.min(1, 1 - root.morphPos / 0.3))
            opacity: compactOp
            visible: compactOp > 0.01

            // Compact Cava Canvas
            Canvas {
                id: compactCava
                anchors.fill: parent
                visible: SpotifyService.hasTrack
                onPaint: {
                    const ctx = getContext("2d");
                    ctx.clearRect(0, 0, width, height);
                    const bars = CavaService.heights;
                    if (!bars || bars.length === 0) return;
                    const padX = 10;
                    const barW = 2;
                    const gap = 3;
                    const step = barW + gap;
                    const usableW = Math.max(0, width - padX * 2);
                    const count = Math.floor((usableW + gap) / step);
                    if (count <= 0) return;
                    const totalW = count * barW + (count - 1) * gap;
                    const startX = (width - totalW) / 2;
                    const maxBarH = Math.min(16, height * 0.5);
                    ctx.fillStyle = Theme.cavaColor;
                    for (let i = 0; i < count; i++) {
                        const pos = count > 1 ? (i / (count - 1)) * (bars.length - 1) : 0;
                        const lo = Math.floor(pos);
                        const hi = Math.min(bars.length - 1, lo + 1);
                        const val = bars[lo] * (1 - (pos - lo)) + bars[hi] * (pos - lo);
                        if (val <= 0.25) continue;
                        const bh = Math.max(2, (val / 15) * maxBarH);
                        const bx = startX + i * step;
                        const by = height - bh;
                        ctx.beginPath();
                        ctx.roundedRect(bx, by, barW, bh, 1, 1);
                        ctx.fill();
                    }
                }
                Connections {
                    target: CavaService
                    function onHeightsChanged() {
                        if (compactCava.visible && compactBox.visible) compactCava.requestPaint();
                    }
                }
            }

            Row {
                anchors.centerIn: parent
                spacing: 8
                opacity: root.compactFading ? 0 : 1
                Behavior on opacity { NumberAnimation { duration: root.compactFading ? 100 : 160 } }

                Text {
                    id: compactIcon
                    visible: SpotifyService.hasTrack
                    anchors.verticalCenter: parent.verticalCenter
                    text: SpotifyService.isPlaying ? SpotifyService.prefixPlaying : SpotifyService.prefixPaused
                    font.family: Theme.fontFallback
                    font.pixelSize: 13
                    color: Theme.spotifyColor
                }

                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    readonly property real iconReserved: SpotifyService.hasTrack ? (compactIcon.implicitWidth + 8) : 0
                    readonly property real maxTextW: Math.max(0, compactBox.width - 30 - iconReserved)
                    width: Math.min(implicitWidth, maxTextW)
                    horizontalAlignment: Text.AlignHCenter
                    text: root.displayedCompactText
                    elide: Text.ElideRight
                    maximumLineCount: 1
                    font.family: Theme.fontMono
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    color: SpotifyService.hasTrack ? Theme.spotifyColor : Theme.rgba(Theme.spotifyColor, 0.65)
                }
            }

            MouseArea {
                anchors.fill: parent
                enabled: compactBox.compactOp > 0.25
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                cursorShape: Qt.PointingHandCursor
                onClicked: (ev) => {
                    if (ev.button === Qt.RightButton) {
                        if (SpotifyService.hasTrack) {
                            ModalService.expandSpotify(root.connector);
                        }
                    } else {
                        SpotifyService.togglePlaying();
                    }
                }
            }
        }

        // --- Expanded Card ---
        Item {
            id: expandedBox
            anchors.fill: parent
            anchors.margins: 2
            readonly property real expandedOp: Math.max(0, Math.min(1, (root.morphPos - 0.22) / 0.58))
            opacity: expandedOp
            visible: expandedOp > 0.01

            MouseArea {
                anchors.fill: parent
                enabled: expandedBox.expandedOp > 0.35
                acceptedButtons: Qt.RightButton
                onClicked: ModalService.collapseSpotify()
            }

            // Ambient bottom Cava
            Canvas {
                id: expandedCava
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                height: 34
                visible: root.isExpanded || expandedBox.expandedOp > 0.05
                onPaint: {
                    const ctx = getContext("2d");
                    ctx.clearRect(0, 0, width, height);
                    const bars = CavaService.heights;
                    if (!bars || bars.length === 0) return;
                    const padX = 24;
                    const barW = 2;
                    const gap = 3;
                    const step = barW + gap;
                    const usableW = Math.max(0, width - padX * 2);
                    const count = Math.floor((usableW + gap) / step);
                    if (count <= 0) return;
                    const totalW = count * barW + (count - 1) * gap;
                    const startX = (width - totalW) / 2;
                    ctx.fillStyle = Theme.cavaAmbientColor;
                    for (let i = 0; i < count; i++) {
                        const pos = count > 1 ? (i / (count - 1)) * (bars.length - 1) : 0;
                        const lo = Math.floor(pos);
                        const hi = Math.min(bars.length - 1, lo + 1);
                        const val = bars[lo] * (1 - (pos - lo)) + bars[hi] * (pos - lo);
                        if (val <= 0.25) continue;
                        const bh = Math.max(2, (val / 15) * (height - 2));
                        const bx = startX + i * step;
                        const by = height - bh;
                        ctx.beginPath();
                        ctx.roundedRect(bx, by, barW, bh, 1, 1);
                        ctx.fill();
                    }
                }
                Connections {
                    target: CavaService
                    function onHeightsChanged() {
                        if (expandedCava.visible && expandedBox.visible) expandedCava.requestPaint();
                    }
                }
            }

            Column {
                id: expandedCol
                width: root.expandedW - 32
                x: 16
                y: 14
                spacing: 0

                // Top row: cover + info
                Row {
                    width: parent.width
                    spacing: 12

                    // 72x72 Cover art with 14px rounded mask
                    Item {
                        width: 72
                        height: 72

                        Rectangle {
                            id: fallbackCover
                            anchors.fill: parent
                            radius: 14
                            color: Theme.surfaceControl
                            border.width: 1
                            border.color: Theme.borderControl
                            visible: SpotifyService.trackCover === ""

                            TintedIcon {
                                anchors.centerIn: parent
                                iconName: "media-optical-audio-symbolic"
                                size: 28
                                tintColor: Theme.rgba(Theme.textMain, 0.45)
                            }
                        }

                        Item {
                            anchors.fill: parent
                            visible: SpotifyService.trackCover !== ""

                            Image {
                                id: coverImg
                                anchors.fill: parent
                                source: SpotifyService.trackCover !== "" ? ("file://" + SpotifyService.trackCover) : ""
                                fillMode: Image.PreserveAspectCrop
                                asynchronous: true
                                cache: false
                                visible: false
                            }

                            Rectangle {
                                id: coverMask
                                anchors.fill: parent
                                radius: 14
                                visible: false
                            }

                            OpacityMask {
                                anchors.fill: parent
                                source: coverImg
                                maskSource: coverMask
                            }
                        }
                    }

                    // Track info
                    Column {
                        width: parent.width - 84
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 2
                        opacity: root.infoFading ? 0 : 1
                        Behavior on opacity { NumberAnimation { duration: root.infoFading ? 100 : 160 } }

                        Text {
                            width: parent.width
                            text: root.displayedTitle || "Spotify"
                            font.family: Theme.fontUi
                            font.pixelSize: 15 // 14.5px CSS rounded
                            font.weight: Font.DemiBold
                            color: Theme.textMain
                            elide: Text.ElideRight
                            maximumLineCount: 1
                        }
                        Text {
                            width: parent.width
                            text: root.displayedArtist
                            visible: text.length > 0
                            font.family: Theme.fontUi
                            font.pixelSize: 13 // 12.5px CSS rounded
                            font.weight: Font.Medium
                            color: Theme.rgba(Theme.textMain, 0.72)
                            elide: Text.ElideRight
                            maximumLineCount: 1
                        }
                        Text {
                            width: parent.width
                            text: root.displayedAlbum
                            visible: text.length > 0 && text !== root.displayedTitle
                            font.family: Theme.fontUi
                            font.pixelSize: 11
                            font.weight: Font.Normal
                            color: Theme.rgba(Theme.textMuted, 0.45)
                            elide: Text.ElideRight
                            maximumLineCount: 1
                        }
                    }
                }

                Item { width: 1; height: 10 }

                // Progress block
                Column {
                    width: parent.width
                    spacing: 2

                    Item {
                        id: progressTrack
                        width: parent.width
                        height: 12

                        Rectangle {
                            y: (parent.height - 4) / 2
                            width: parent.width
                            height: 4
                            radius: 2
                            color: Qt.rgba(1, 1, 1, 0.1)
                        }

                        Rectangle {
                            readonly property real val: SpotifyService.progress
                            visible: val > 0.004
                            y: (parent.height - 4) / 2
                            width: Math.max(4, parent.width * val)
                            height: 4
                            radius: 2
                            color: Qt.rgba(196 / 255, 67 / 255, 86 / 255, 0.78)
                        }

                        MouseArea {
                            anchors.fill: parent
                            enabled: expandedBox.expandedOp > 0.35
                            cursorShape: Qt.PointingHandCursor
                            onPressed: (ev) => SpotifyService.seek(ev.x / progressTrack.width)
                            onPositionChanged: (ev) => {
                                if (pressed) SpotifyService.seek(ev.x / progressTrack.width);
                            }
                        }
                    }

                    Item {
                        width: parent.width
                        height: 16

                        Text {
                            anchors.left: parent.left
                            anchors.verticalCenter: parent.verticalCenter
                            text: SpotifyService.positionFormatted
                            font.family: Theme.fontMono
                            font.pixelSize: 11
                            font.weight: Font.Medium
                            color: Theme.rgba(Theme.textMuted, 0.5)
                        }

                        Text {
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            text: SpotifyService.lengthFormatted
                            font.family: Theme.fontMono
                            font.pixelSize: 11
                            font.weight: Font.Medium
                            color: Theme.rgba(Theme.textMuted, 0.5)
                        }
                    }
                }

                // Playback controls
                Row {
                    anchors.horizontalCenter: parent.horizontalCenter
                    spacing: 32

                    component MediaBtn: Item {
                        property string iconFile: ""
                        property int iconSize: 22
                        signal clicked()
                        width: iconSize + 16
                        height: iconSize + 4

                        TintedIcon {
                            anchors.centerIn: parent
                            iconSource: Theme.iconsDir + "/" + parent.iconFile
                            size: parent.iconSize
                            tintColor: Theme.textMain
                            opacity: btnMouse.pressed ? 0.7 : (btnMouse.containsMouse ? 1.0 : 0.85)
                            scale: btnMouse.pressed ? 0.92 : (btnMouse.containsMouse ? 1.12 : 1.0)
                            Behavior on opacity { NumberAnimation { duration: 160 } }
                            Behavior on scale { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                        }

                        MouseArea {
                            id: btnMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            enabled: expandedBox.expandedOp > 0.35
                            cursorShape: Qt.PointingHandCursor
                            onClicked: parent.clicked()
                        }
                    }

                    MediaBtn {
                        anchors.verticalCenter: parent.verticalCenter
                        iconFile: "ios-prev.svg"
                        iconSize: 22
                        onClicked: SpotifyService.previous()
                    }
                    MediaBtn {
                        anchors.verticalCenter: parent.verticalCenter
                        iconFile: SpotifyService.isPlaying ? "ios-pause.svg" : "ios-play.svg"
                        iconSize: 28
                        onClicked: SpotifyService.togglePlaying()
                    }
                    MediaBtn {
                        anchors.verticalCenter: parent.verticalCenter
                        iconFile: "ios-next.svg"
                        iconSize: 22
                        onClicked: SpotifyService.next()
                    }
                }
            }
        }
    }
}
