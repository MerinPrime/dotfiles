import QtQuick
import "../.."
import "../../services"

Rectangle {
    id: root

    property string clockText: Qt.formatDateTime(new Date(), "hh:mm AP")

    implicitWidth: clockLabel.implicitWidth + 34 // 15px*2 padding + 2px*2 border
    implicitHeight: 38
    width: implicitWidth
    height: 38
    radius: Theme.radiusBar
    color: clockMouse.containsMouse ? Theme.surfaceBarHover : Theme.surfaceBar
    border.width: 2
    border.color: clockMouse.containsMouse ? Theme.borderActive : Theme.borderSubtle

    Behavior on color { ColorAnimation { duration: 250; easing.type: Easing.OutCubic } }
    Behavior on border.color { ColorAnimation { duration: 250; easing.type: Easing.OutCubic } }

    Timer {
        interval: 5000
        repeat: true
        running: true
        onTriggered: root.clockText = Qt.formatDateTime(new Date(), "hh:mm AP")
    }

    Text {
        id: clockLabel
        anchors.centerIn: parent
        text: root.clockText
        font.family: Theme.fontMono
        font.pixelSize: 12
        font.weight: Font.DemiBold
        color: Theme.textMain
    }

    MouseArea {
        id: clockMouse
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: ModalService.toggleModal("controlcenter")
    }
}
