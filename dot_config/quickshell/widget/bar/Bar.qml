import QtQuick
import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    required property var modelData
    readonly property string connector: modelData ? modelData.name : ""
    readonly property int monWidth: modelData ? modelData.width : 3440

    screen: modelData
    visible: true
    color: "transparent"
    implicitHeight: 48
    exclusionMode: ExclusionMode.Normal
    exclusiveZone: 48

    anchors {
        top: true
        left: true
        right: true
    }

    WlrLayershell.namespace: "qs-bar"
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

    Item {
        id: barContent
        anchors.fill: parent
        anchors.topMargin: 10
        anchors.leftMargin: 24
        anchors.rightMargin: 24

        Row {
            anchors.left: parent.left
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8

            Workspaces {}
            Hardware {}
        }

        Row {
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8

            NotificationPill {
                connector: root.connector
                monitorWidth: root.monWidth
            }
            RightPills {
                connector: root.connector
            }
            Clock {}
            PowerPill {}
        }
    }
}
