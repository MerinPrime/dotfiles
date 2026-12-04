import QtQuick
import Quickshell.Io
import "../.."
import "../common"

Rectangle {
    id: root

    property bool expanded: false
    readonly property bool anyHovered: pillHover.hovered || rebootMouse.containsMouse || powerMouse.containsMouse

    onAnyHoveredChanged: {
        if (anyHovered) {
            leaveTimer.stop();
            if (!root.expanded && !enterTimer.running) {
                enterTimer.start();
            }
        } else {
            enterTimer.stop();
            if (root.expanded && !leaveTimer.running) {
                leaveTimer.start();
            }
        }
    }

    Process { id: sysProc }

    Timer {
        id: enterTimer
        interval: 110
        repeat: false
        onTriggered: root.expanded = true
    }

    Timer {
        id: leaveTimer
        interval: 180
        repeat: false
        onTriggered: root.expanded = false
    }

    HoverHandler {
        id: pillHover
    }

    implicitHeight: 38
    height: 38
    implicitWidth: 38 + Math.round(rebootReveal.width)
    width: implicitWidth
    radius: Theme.radiusBar
    color: expanded ? Theme.surfaceBarHover : Theme.surfaceBar
    border.width: 2
    border.color: expanded ? Theme.borderActive : Theme.borderSubtle

    Behavior on color { ColorAnimation { duration: 280; easing.type: Easing.OutCubic } }
    Behavior on border.color { ColorAnimation { duration: 280; easing.type: Easing.OutCubic } }

    Row {
        anchors.verticalCenter: parent.verticalCenter
        anchors.right: parent.right
        anchors.rightMargin: 2
        spacing: 0

        Item {
            id: rebootReveal
            clip: true
            anchors.verticalCenter: parent.verticalCenter
            height: 34
            width: root.expanded ? 34 : 0 // 6px left pad + 26px btn + 2px right margin

            Behavior on width {
                NumberAnimation { duration: 240; easing.type: Easing.OutCubic }
            }

            Rectangle {
                id: rebootBtn
                anchors.right: parent.right
                anchors.rightMargin: 2
                y: 4
                width: 26
                height: 26
                radius: 13
                color: rebootMouse.containsMouse ? Theme.rgba(Theme.accentActive, 0.14) : "transparent"
                scale: rebootMouse.containsMouse ? 1.06 : 1.0

                Behavior on color { ColorAnimation { duration: 160; easing.type: Easing.OutCubic } }
                Behavior on scale { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }

                TintedIcon {
                    anchors.centerIn: parent
                    iconName: "system-reboot-symbolic"
                    size: 14
                    tintColor: rebootMouse.containsMouse ? Theme.accentActive : Theme.rgba(Theme.textMain, 0.68)
                }

                MouseArea {
                    id: rebootMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: sysProc.exec(["systemctl", "reboot"])
                }
            }
        }

        // Main shutdown button
        Item {
            width: 34
            height: 34
            anchors.verticalCenter: parent.verticalCenter

            TintedIcon {
                anchors.centerIn: parent
                iconName: "system-shutdown-symbolic"
                size: 15
                tintColor: (root.expanded || powerMouse.containsMouse) ? Theme.accentActive : Theme.textMain
                scale: (root.expanded || powerMouse.containsMouse) ? 1.1 : 1.0
                Behavior on scale { NumberAnimation { duration: 240; easing.type: Easing.OutBack } }
            }

            MouseArea {
                id: powerMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: sysProc.exec(["systemctl", "poweroff"])
            }
        }
    }
}
