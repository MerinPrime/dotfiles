import QtQuick
import "../.."

Item {
    id: root

    property real value: 0
    property color trackColor: Theme.meterTrack
    property color fillColor: Theme.meterFill
    property color highFillColor: Theme.meterFillHigh
    property real highThreshold: 0.8
    property bool shrinkToZero: false
    property bool smoothIncrease: false

    implicitWidth: 3
    implicitHeight: 14
    width: 3
    height: 14

    readonly property real targetValue: Math.max(0, Math.min(1, value))
    property real displayValue: targetValue

    onTargetValueChanged: {
        if (!smoothIncrease || !visible || targetValue <= displayValue) {
            displayValue = targetValue;
        }
    }

    onVisibleChanged: {
        if (visible) {
            displayValue = targetValue;
        }
    }

    FrameAnimation {
        running: root.smoothIncrease && root.visible && (root.targetValue - root.displayValue) > 0.002
        onTriggered: {
            const dt = Math.min(0.05, Math.max(0.001, frameTime));
            const diff = root.targetValue - root.displayValue;
            if (diff <= 0.002) {
                root.displayValue = root.targetValue;
            } else {
                root.displayValue += diff * (1 - Math.exp(-dt * 20.0));
            }
        }
    }

    readonly property real clamped: Math.max(0, Math.min(1, displayValue))
    readonly property real fillH: shrinkToZero
        ? (clamped > 0.002 ? clamped * height : 0)
        : (clamped > 0.005 ? Math.max(width, clamped * height) : 0)

    Rectangle {
        anchors.fill: parent
        radius: width / 2
        color: root.trackColor
    }

    Rectangle {
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        height: root.fillH
        radius: Math.min(width / 2, root.fillH / 2)
        visible: root.fillH > 0
        color: root.clamped > root.highThreshold ? root.highFillColor : root.fillColor
    }
}
