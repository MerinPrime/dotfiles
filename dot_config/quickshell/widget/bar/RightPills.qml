pragma ComponentBehavior: Bound
import QtQuick
import "../.."
import "../../services"
import "../common"

Item {
    id: root

    property string connector: ""
    readonly property bool isExpanded: ModalService.brightnessExpandedMonitor === connector

    readonly property int collapsedH: 38
    readonly property int expandedH: 98

    // Reserve exact horizontal space in Bar's Row while capsule grows downward
    implicitWidth: 66 + Math.round(sliderReveal.width)
    implicitHeight: 38
    width: implicitWidth
    height: 38

    Component.onCompleted: BrightnessService.init(connector)

    property bool panelHovered: false
    property bool isIslandHovered: false
    property bool brightExpanded: false
    property bool warmthHovered: false
    property bool dimHovered: false
    property bool autoHovered: false
    property bool rgbHovered: false

    readonly property bool anyHover: islandHover.hovered
        || vpnMouse.containsMouse
        || brightHover.hovered
        || brightTrackMouse.containsMouse
        || warmthHovered
        || dimHovered
        || autoHovered
        || rgbHovered

    onAnyHoverChanged: {
        isIslandHovered = anyHover;
        if (anyHover) {
            panelLeaveTimer.stop();
            hoverLeaveTimer.stop();
            panelHovered = true;
        } else {
            panelLeaveTimer.restart();
            if (isExpanded) {
                hoverLeaveTimer.interval = 500;
                hoverLeaveTimer.restart();
            }
        }
    }

    Timer {
        id: panelLeaveTimer
        interval: 180
        repeat: false
        onTriggered: {
            root.panelHovered = false;
            if (!root.isExpanded) {
                root.brightExpanded = false;
            }
        }
    }

    Timer {
        id: brightEnterTimer
        interval: 120
        repeat: false
        onTriggered: root.brightExpanded = true
    }

    Timer {
        id: hoverLeaveTimer
        interval: 500
        repeat: false
        onTriggered: {
            if (root.isExpanded && !root.isIslandHovered) {
                ModalService.collapseBrightness();
            }
        }
    }

    readonly property bool brightHovered: brightHover.hovered || brightTrackMouse.containsMouse
    onBrightHoveredChanged: {
        if (brightHovered) {
            if (!brightExpanded && !brightEnterTimer.running) {
                brightEnterTimer.start();
            }
        } else {
            brightEnterTimer.stop();
            if (!panelHovered && !isExpanded && brightExpanded) {
                brightExpanded = false;
            }
        }
    }

    property real morphPos: 0
    property real morphVel: 0
    property real morphTarget: isExpanded ? 1 : 0

    onIsExpandedChanged: {
        if (isExpanded) {
            brightEnterTimer.stop();
            brightExpanded = true;
            morphTarget = 1;
            if (!isIslandHovered) {
                hoverLeaveTimer.interval = 2200;
                hoverLeaveTimer.restart();
            }
        } else {
            hoverLeaveTimer.stop();
            morphTarget = 0;
            if (!panelHovered) {
                brightExpanded = false;
            }
        }
    }

    readonly property bool needsSpring:
        Math.abs(morphTarget - morphPos) >= 0.001 || Math.abs(morphVel) >= 0.005

    FrameAnimation {
        running: root.needsSpring
        onTriggered: {
            const dt = Math.min(0.05, Math.max(0.001, frameTime));
            const expanding = root.morphTarget > 0.5;
            const mStiff = expanding ? 280 : 360;
            const mDamp = expanding ? 30 : 36;
            const mForce = (root.morphTarget - root.morphPos) * mStiff;
            root.morphVel += (mForce - root.morphVel * mDamp) * dt;
            root.morphPos += root.morphVel * dt;

            if (Math.abs(root.morphTarget - root.morphPos) < 0.001 && Math.abs(root.morphVel) < 0.005) {
                root.morphPos = root.morphTarget;
                root.morphVel = 0;
            }
        }
    }

    readonly property real clampedM: Math.max(0, Math.min(1, morphPos))
    readonly property int curH: Math.max(collapsedH, Math.round(collapsedH + (expandedH - collapsedH) * clampedM))

    // Expose the visual capsule item for Bar's input mask
    readonly property alias capsuleItem: island

    component ExtraSliderRow: Rectangle {
        id: rowPill

        required property string iconName
        required property real value
        required property color fillColor
        signal edited(real newValue)
        signal wheeled(real delta)
        signal resetRequested()

        readonly property bool rowHovered: rowHover.hovered || trackMouse.containsMouse

        height: 26
        width: 104 // matches brightPill: 79 (sliderWrap) + 25 (icon+pad)
        radius: 10
        color: rowHovered ? Theme.rgba(Theme.accentActive, 0.08) : "transparent"

        Behavior on color { ColorAnimation { duration: 200; easing.type: Easing.OutCubic } }

        HoverHandler {
            id: rowHover
        }

        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.RightButton | Qt.MiddleButton
            cursorShape: Qt.PointingHandCursor
            onClicked: (ev) => {
                if (ev.button === Qt.RightButton) {
                    ModalService.collapseBrightness();
                } else if (ev.button === Qt.MiddleButton) {
                    rowPill.resetRequested();
                }
            }
        }

        WheelHandler {
            onWheel: (ev) => {
                rowPill.wheeled(ev.angleDelta.y > 0 ? 0.05 : -0.05);
            }
        }

        Row {
            anchors.verticalCenter: parent.verticalCenter
            anchors.right: parent.right
            anchors.rightMargin: 5
            spacing: 0

            Item {
                anchors.verticalCenter: parent.verticalCenter
                x: 3
                width: 79
                height: 24

                Item {
                    x: 3
                    y: 0
                    width: 72
                    height: 24

                    readonly property real pad: 4
                    readonly property real trackW: Math.max(1, width - pad * 2)
                    readonly property real barH: 4
                    readonly property real val: Math.max(0, Math.min(1, rowPill.value))

                    Rectangle {
                        x: parent.pad
                        y: (parent.height - parent.barH) / 2
                        width: parent.trackW
                        height: parent.barH
                        radius: parent.barH / 2
                        color: Qt.rgba(1, 1, 1, 0.08)
                    }

                    Rectangle {
                        visible: parent.val > 0.005
                        x: parent.pad
                        y: (parent.height - parent.barH) / 2
                        width: Math.max(parent.barH, parent.trackW * parent.val)
                        height: parent.barH
                        radius: parent.barH / 2
                        color: rowPill.fillColor
                    }

                    MouseArea {
                        id: trackMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                        cursorShape: Qt.PointingHandCursor
                        function updateFromX(mx) {
                            const norm = (mx - parent.pad) / parent.trackW;
                            rowPill.edited(norm);
                        }
                        onPressed: (ev) => {
                            if (ev.button === Qt.RightButton) {
                                ModalService.collapseBrightness();
                                return;
                            }
                            if (ev.button === Qt.MiddleButton) {
                                rowPill.resetRequested();
                                return;
                            }
                            updateFromX(ev.x);
                        }
                        onPositionChanged: (ev) => {
                            if (pressed && (ev.buttons & Qt.LeftButton)) updateFromX(ev.x);
                        }
                    }
                }
            }

            TintedIcon {
                anchors.verticalCenter: parent.verticalCenter
                iconName: rowPill.iconName
                size: 15
                tintColor: Theme.textMain
            }
        }
    }

    Rectangle {
        id: island
        anchors.right: parent.right
        anchors.top: parent.top
        width: 66 + Math.round(sliderReveal.width)
        height: root.curH
        clip: true
        radius: Math.round(Theme.radiusBar + (20 - Theme.radiusBar) * root.clampedM)
        border.width: 2
        color: (root.panelHovered || root.isExpanded) ? Theme.surfaceBarHover : Theme.surfaceBar
        border.color: (root.panelHovered || root.isExpanded) ? Theme.borderActive : Theme.borderSubtle

        Behavior on color { ColorAnimation { duration: 250; easing.type: Easing.OutCubic } }
        Behavior on border.color { ColorAnimation { duration: 250; easing.type: Easing.OutCubic } }

        HoverHandler {
            id: islandHover
        }

        Column {
            anchors.top: parent.top
            anchors.right: parent.right
            anchors.topMargin: 6
            anchors.rightMargin: 6
            spacing: 4

            // Top row: VPN + Brightness
            Row {
                anchors.right: parent.right
                spacing: 4
                height: 26

                Rectangle {
                    id: vpnPill
                    readonly property bool vpnActive: VpnService.status === "connected"
                    anchors.verticalCenter: parent.verticalCenter
                    width: 25
                    height: 26
                    radius: 10
                    color: {
                        if (vpnActive) return Theme.rgba(Theme.accentActive, 0.14);
                        if (vpnMouse.containsMouse) return Theme.rgba(Theme.accentActive, 0.08);
                        return "transparent";
                    }
                    Behavior on color { ColorAnimation { duration: 200; easing.type: Easing.OutCubic } }

                    TintedIcon {
                        anchors.centerIn: parent
                        iconName: "network-vpn-symbolic"
                        size: 15
                        tintColor: vpnPill.vpnActive ? Theme.spotifyColor : Theme.textMain
                    }

                    MouseArea {
                        id: vpnMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        cursorShape: Qt.PointingHandCursor
                        onClicked: (ev) => {
                            if (ev.button === Qt.RightButton) {
                                ModalService.toggleBrightness(root.connector);
                            } else {
                                VpnService.toggleVpn();
                            }
                        }
                    }
                }

                Rectangle {
                    id: brightPill
                    anchors.verticalCenter: parent.verticalCenter
                    height: 26
                    width: Math.round(sliderReveal.width) + 25
                    radius: 10
                    color: root.brightHovered ? Theme.rgba(Theme.accentActive, 0.08) : "transparent"

                    Behavior on color { ColorAnimation { duration: 200; easing.type: Easing.OutCubic } }

                    HoverHandler {
                        id: brightHover
                    }

                    MouseArea {
                        anchors.fill: parent
                        acceptedButtons: Qt.RightButton
                        cursorShape: Qt.PointingHandCursor
                        onClicked: ModalService.toggleBrightness(root.connector)
                    }

                    WheelHandler {
                        onWheel: (ev) => {
                            const step = ev.angleDelta.y > 0 ? 0.05 : -0.05;
                            BrightnessService.setBrightness(BrightnessService.brightness + step, root.connector);
                        }
                    }

                    Row {
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.right: parent.right
                        anchors.rightMargin: 5
                        spacing: 0

                        Item {
                            id: sliderReveal
                            clip: true
                            anchors.verticalCenter: parent.verticalCenter
                            height: 24
                            width: root.brightExpanded ? 79 : 0

                            Behavior on width {
                                NumberAnimation { duration: 240; easing.type: Easing.OutCubic }
                            }

                            Item {
                                id: sliderTrackWrap
                                x: 3
                                y: 0
                                width: 72
                                height: 24

                                readonly property real pad: 4
                                readonly property real trackW: Math.max(1, width - pad * 2)
                                readonly property real barH: 4

                                Rectangle {
                                    x: sliderTrackWrap.pad
                                    y: (sliderTrackWrap.height - sliderTrackWrap.barH) / 2
                                    width: sliderTrackWrap.trackW
                                    height: sliderTrackWrap.barH
                                    radius: sliderTrackWrap.barH / 2
                                    color: Qt.rgba(1, 1, 1, 0.08)
                                }

                                Rectangle {
                                    readonly property real val: Math.max(0, Math.min(1, BrightnessService.brightness))
                                    visible: val > 0.005
                                    x: sliderTrackWrap.pad
                                    y: (sliderTrackWrap.height - sliderTrackWrap.barH) / 2
                                    width: Math.max(sliderTrackWrap.barH, sliderTrackWrap.trackW * val)
                                    height: sliderTrackWrap.barH
                                    radius: sliderTrackWrap.barH / 2
                                    color: Qt.rgba(196 / 255, 67 / 255, 86 / 255, 0.65)
                                }

                                MouseArea {
                                    id: brightTrackMouse
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    acceptedButtons: Qt.LeftButton | Qt.RightButton
                                    cursorShape: Qt.PointingHandCursor
                                    function updateFromX(mx) {
                                        const norm = (mx - sliderTrackWrap.pad) / sliderTrackWrap.trackW;
                                        BrightnessService.setBrightness(norm, root.connector);
                                    }
                                    onPressed: (ev) => {
                                        if (ev.button === Qt.RightButton) {
                                            ModalService.toggleBrightness(root.connector);
                                            return;
                                        }
                                        updateFromX(ev.x);
                                    }
                                    onPositionChanged: (ev) => {
                                        if (pressed && (ev.buttons & Qt.LeftButton)) updateFromX(ev.x);
                                    }
                                }
                            }
                        }

                        TintedIcon {
                            anchors.verticalCenter: parent.verticalCenter
                            iconName: "display-brightness-symbolic"
                            size: 15
                            tintColor: Theme.textMain
                        }
                    }
                }
            }

            // Expanded Row 2: AUTO button + Warmth slider
            Row {
                anchors.right: parent.right
                spacing: 4
                height: 26
                readonly property real reveal: Math.max(0, Math.min(1, (root.morphPos - 0.15) / 0.65))
                opacity: reveal
                visible: reveal > 0.01

                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 25
                    height: 26
                    radius: 10
                    color: {
                        if (BrightnessService.autoMode) return Theme.rgba(Theme.accentActive, 0.14);
                        if (autoMouse.containsMouse) return Theme.rgba(Theme.accentActive, 0.08);
                        return "transparent";
                    }
                    Behavior on color { ColorAnimation { duration: 200; easing.type: Easing.OutCubic } }

                    Text {
                        anchors.centerIn: parent
                        text: "A"
                        font.family: Theme.fontMono
                        font.pixelSize: 11
                        font.weight: Font.Bold
                        color: BrightnessService.autoMode ? Theme.spotifyColor : Theme.textMain
                    }

                    MouseArea {
                        id: autoMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        cursorShape: Qt.PointingHandCursor
                        onContainsMouseChanged: root.autoHovered = containsMouse
                        onClicked: (ev) => {
                            if (ev.button === Qt.RightButton) {
                                ModalService.collapseBrightness();
                            } else {
                                BrightnessService.toggleAutoMode();
                            }
                        }
                    }
                }

                ExtraSliderRow {
                    anchors.verticalCenter: parent.verticalCenter
                    iconName: "redshift-status-on-symbolic"
                    value: BrightnessService.warmth
                    fillColor: Qt.rgba(235 / 255, 145 / 255, 75 / 255, 0.78)
                    onRowHoveredChanged: root.warmthHovered = rowHovered
                    onEdited: (v) => BrightnessService.setWarmth(v)
                    onWheeled: (d) => BrightnessService.setWarmth(BrightnessService.warmth + d)
                    onResetRequested: BrightnessService.setWarmth(0)
                }
            }

            // Expanded Row 3: RGB button + Software Dim slider
            Row {
                anchors.right: parent.right
                spacing: 4
                height: 26
                readonly property real reveal: Math.max(0, Math.min(1, (root.morphPos - 0.25) / 0.65))
                opacity: reveal
                visible: reveal > 0.01

                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 25
                    height: 26
                    radius: 10
                    color: {
                        if (BrightnessService.rgbEnabled) return Theme.rgba(Theme.accentActive, 0.14);
                        if (rgbMouse.containsMouse) return Theme.rgba(Theme.accentActive, 0.08);
                        return "transparent";
                    }
                    Behavior on color { ColorAnimation { duration: 200; easing.type: Easing.OutCubic } }

                    Text {
                        anchors.centerIn: parent
                        text: "RGB"
                        font.family: Theme.fontMono
                        font.pixelSize: 8
                        font.weight: Font.Bold
                        color: BrightnessService.rgbEnabled ? Theme.spotifyColor : Theme.textMain
                    }

                    MouseArea {
                        id: rgbMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        cursorShape: Qt.PointingHandCursor
                        onContainsMouseChanged: root.rgbHovered = containsMouse
                        onClicked: (ev) => {
                            if (ev.button === Qt.RightButton) {
                                ModalService.collapseBrightness();
                            } else {
                                BrightnessService.toggleRgb();
                            }
                        }
                    }
                }

                ExtraSliderRow {
                    anchors.verticalCenter: parent.verticalCenter
                    iconName: "night-light-symbolic"
                    value: BrightnessService.softwareDim
                    fillColor: Qt.rgba(196 / 255, 67 / 255, 86 / 255, 0.78)
                    onRowHoveredChanged: root.dimHovered = rowHovered
                    onEdited: (v) => BrightnessService.setSoftwareDim(v)
                    onWheeled: (d) => BrightnessService.setSoftwareDim(BrightnessService.softwareDim + d)
                    onResetRequested: BrightnessService.setSoftwareDim(0)
                }
            }
        }
    }
}
