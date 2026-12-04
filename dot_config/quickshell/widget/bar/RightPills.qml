import QtQuick
import "../.."
import "../../services"
import "../common"

Rectangle {
    id: root

    property string connector: ""
    readonly property bool panelHovered: _panelRawHover

    property bool _panelRawHover: false
    readonly property bool _anyPanelHover: panelHover.hovered || vpnMouse.containsMouse || brightPill.selfHovered

    on_AnyPanelHoverChanged: {
        if (_anyPanelHover) {
            panelLeaveTimer.stop();
            _panelRawHover = true;
        } else {
            panelLeaveTimer.restart();
        }
    }

    Component.onCompleted: BrightnessService.init(connector)

    implicitWidth: 66 + Math.round(sliderReveal.width) // 2px border*2 + 6px*2 outer pad + 25px vpn + 4px gap + 25px bright
    implicitHeight: 38
    width: implicitWidth
    height: 38
    radius: Theme.radiusBar
    color: panelHovered ? Theme.surfaceBarHover : Theme.surfaceBar
    border.width: 2
    border.color: panelHovered ? Theme.borderActive : Theme.borderSubtle

    Behavior on color { ColorAnimation { duration: 250; easing.type: Easing.OutCubic } }
    Behavior on border.color { ColorAnimation { duration: 250; easing.type: Easing.OutCubic } }

    Timer {
        id: panelLeaveTimer
        interval: 180
        repeat: false
        onTriggered: root._panelRawHover = false
    }

    HoverHandler {
        id: panelHover
    }

    Row {
        id: pillsRow
        anchors.verticalCenter: parent.verticalCenter
        anchors.right: parent.right
        anchors.rightMargin: 6
        spacing: 4

        // VPN Pill
        Rectangle {
            id: vpnPill
            readonly property bool vpnActive: VpnService.status === "connected"
            anchors.verticalCenter: parent.verticalCenter
            width: 25 // 15px icon + 5px*2 padding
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
                cursorShape: Qt.PointingHandCursor
                onClicked: VpnService.toggleVpn()
            }
        }

        // Brightness Pill
        Rectangle {
            id: brightPill
            property bool expanded: false
            readonly property bool selfHovered: brightHover.hovered || sliderMouse.containsMouse

            Timer {
                id: brightEnterTimer
                interval: 120
                repeat: false
                onTriggered: brightPill.expanded = true
            }

            Connections {
                target: root
                function onPanelHoveredChanged() {
                    if (!root.panelHovered && !brightPill.selfHovered && brightPill.expanded) {
                        brightPill.expanded = false;
                    }
                }
            }

            onSelfHoveredChanged: {
                if (selfHovered) {
                    if (!brightPill.expanded && !brightEnterTimer.running) {
                        brightEnterTimer.start();
                    }
                } else {
                    brightEnterTimer.stop();
                    if (!root.panelHovered && brightPill.expanded) {
                        brightPill.expanded = false;
                    }
                }
            }

            HoverHandler {
                id: brightHover
            }

            WheelHandler {
                onWheel: (ev) => {
                    const step = ev.angleDelta.y > 0 ? 0.05 : -0.05;
                    BrightnessService.setBrightness(BrightnessService.brightness + step, root.connector);
                }
            }

            anchors.verticalCenter: parent.verticalCenter
            height: 26
            width: Math.round(sliderReveal.width) + 25 // 5px pad*2 + 15px icon
            radius: 10
            color: (selfHovered || expanded) ? Theme.rgba(Theme.accentActive, 0.08) : "transparent"

            Behavior on color { ColorAnimation { duration: 200; easing.type: Easing.OutCubic } }

            Row {
                id: brightRow
                anchors.verticalCenter: parent.verticalCenter
                anchors.right: parent.right
                anchors.rightMargin: 5
                spacing: 0

                Item {
                    id: sliderReveal
                    clip: true
                    anchors.verticalCenter: parent.verticalCenter
                    height: 24
                    width: brightPill.expanded ? 79 : 0 // 3px extra left pad + 72px slider + 4px margin-right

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
                            id: sliderMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            function updateFromX(mx) {
                                const norm = (mx - sliderTrackWrap.pad) / sliderTrackWrap.trackW;
                                BrightnessService.setBrightness(norm, root.connector);
                            }
                            onPressed: (ev) => updateFromX(ev.x)
                            onPositionChanged: (ev) => {
                                if (pressed) updateFromX(ev.x);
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
}
