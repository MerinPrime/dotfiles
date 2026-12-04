pragma ComponentBehavior: Bound
import QtQuick
import "../.."
import "../../services"
import "../common"

Rectangle {
    id: root

    property bool panelHovered: false

    implicitWidth: hwRow.implicitWidth + 8 // 2px border*2 + 2px padding*2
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
        onTriggered: root.panelHovered = false
    }

    HoverHandler {
        onHoveredChanged: {
            if (hovered) {
                panelLeaveTimer.stop();
                root.panelHovered = true;
            } else {
                panelLeaveTimer.restart();
            }
        }
    }

    component HardwarePill: Rectangle {
        id: pill
        property real load: 0
        property int temp: 0
        property string iconPath: ""
        property bool expanded: false
        property bool selfHovered: false
        property real displayLoad: load

        // Framerate-independent exponential smoothing matching Hardware.tsx
        FrameAnimation {
            running: Math.abs(pill.load - pill.displayLoad) >= 0.004
            onTriggered: {
                const target = Math.max(0, Math.min(1, pill.load));
                const diff = target - pill.displayLoad;
                if (Math.abs(diff) < 0.004) {
                    pill.displayLoad = target;
                } else {
                    const dt = Math.min(0.1, frameTime);
                    pill.displayLoad += diff * (1 - Math.exp(-dt * 5.0));
                }
            }
        }

        Timer {
            id: enterTimer
            interval: 180
            repeat: false
            onTriggered: pill.expanded = true
        }

        Connections {
            target: root
            function onPanelHoveredChanged() {
                if (!root.panelHovered && !pill.selfHovered && pill.expanded) {
                    pill.expanded = false;
                }
            }
        }

        HoverHandler {
            onHoveredChanged: {
                pill.selfHovered = hovered;
                if (hovered) {
                    if (!pill.expanded && !enterTimer.running) {
                        enterTimer.start();
                    }
                } else {
                    enterTimer.stop();
                    if (!root.panelHovered && pill.expanded) {
                        pill.expanded = false;
                    }
                }
            }
        }

        implicitHeight: 26
        height: 26
        width: Math.round(contentRow.implicitWidth) + 8
        radius: 10
        color: (selfHovered || expanded) ? Theme.rgba(Theme.accentActive, 0.08) : "transparent"

        Behavior on color { ColorAnimation { duration: 200; easing.type: Easing.OutCubic } }

        Row {
            id: contentRow
            anchors.verticalCenter: parent.verticalCenter
            anchors.left: parent.left
            anchors.leftMargin: 4
            spacing: 0

            TintedIcon {
                anchors.verticalCenter: parent.verticalCenter
                iconSource: pill.iconPath
                size: 14
                tinted: false
            }

            Item { width: 6; height: 1 }

            VerticalMeter {
                anchors.verticalCenter: parent.verticalCenter
                value: pill.displayLoad
            }

            Item {
                id: statsReveal
                clip: true
                anchors.verticalCenter: parent.verticalCenter
                height: 26
                width: pill.expanded ? (statsLabel.implicitWidth + 12) : 0

                Behavior on width {
                    NumberAnimation { duration: 250; easing.type: Easing.OutCubic }
                }

                Text {
                    id: statsLabel
                    anchors.verticalCenter: parent.verticalCenter
                    anchors.left: parent.left
                    anchors.leftMargin: 7
                    text: Math.round(pill.load * 100) + "% " + pill.temp + "°C"
                    font.family: Theme.fontMono
                    font.pixelSize: 12
                    font.weight: Font.DemiBold
                    color: Theme.textMain
                }
            }
        }
    }

    Row {
        id: hwRow
        anchors.centerIn: parent
        spacing: 4 // 2px margin each side

        HardwarePill {
            anchors.verticalCenter: parent.verticalCenter
            load: HardwareService.cpuUsage
            temp: HardwareService.cpuTemp
            iconPath: Theme.iconsDir + "/cpu.svg"
        }

        HardwarePill {
            anchors.verticalCenter: parent.verticalCenter
            load: HardwareService.gpuUsage
            temp: HardwareService.gpuTemp
            iconPath: Theme.iconsDir + "/gpu.svg"
        }
    }
}
