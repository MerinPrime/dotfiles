pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import "../.."
import "../../services"

PanelWindow {
    id: root

    readonly property bool shouldBeOpen: NotificationService.isDropdownOpen
    property bool cardOpen: false
    property var cachedActions: []
    property int cachedNotifId: -1
    property var cachedValue: null

    screen: {
        const mons = Quickshell.screens;
        const target = NotificationService.anchorConnector || HyprlandService.focusedMonitorName;
        for (let i = 0; i < mons.length; i++) {
            if (mons[i].name === target) return mons[i];
        }
        return mons.length > 0 ? mons[0] : null;
    }

    visible: false
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    margins.top: 40
    margins.right: Math.max(20, NotificationService.anchorRightMargin - 4)
    implicitWidth: Math.max(188, floatCol.implicitWidth + 8)
    implicitHeight: floatCol.implicitHeight + 20

    anchors {
        top: true
        right: true
    }

    WlrLayershell.namespace: "qs-notifications"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

    Timer {
        id: openTimer
        interval: 32
        repeat: false
        onTriggered: {
            if (root.shouldBeOpen) root.cardOpen = true;
        }
    }

    Timer {
        id: closeTimer
        interval: 260
        repeat: false
        onTriggered: {
            if (!root.shouldBeOpen) root.visible = false;
        }
    }

    function syncCachedFromTop() {
        const list = NotificationService.popupList;
        if (!list || list.length === 0) return;
        const top = list[0];
        const extra = [];
        const rawActs = top.actions || [];
        for (let i = 0; i < rawActs.length; i++) {
            if (rawActs[i].id !== "default") extra.push(rawActs[i]);
        }
        if (extra.length > 0 || top.value !== null) {
            root.cachedNotifId = top.id;
            root.cachedActions = extra;
            root.cachedValue = top.value;
        }
    }

    Connections {
        target: NotificationService
        function onPopupListChanged() {
            root.syncCachedFromTop();
        }
    }

    onShouldBeOpenChanged: {
        if (shouldBeOpen) {
            closeTimer.stop();
            syncCachedFromTop();
            if (!visible) {
                cardOpen = false;
                visible = true;
                openTimer.restart();
            } else {
                cardOpen = true;
            }
        } else {
            openTimer.stop();
            cardOpen = false;
            if (visible && !closeTimer.running) {
                closeTimer.restart();
            }
        }
    }

    property int _hoveredActCount: 0
    readonly property bool anyCardHovered: shellHover.hovered || islandHover.hovered || _hoveredActCount > 0

    onAnyCardHoveredChanged: NotificationService.setCardHovered(anyCardHovered)

    Item {
        id: shellBox
        anchors.fill: parent

        HoverHandler {
            id: shellHover
        }

        Column {
            id: floatCol
            x: 4
            y: 12
            spacing: 6

            opacity: root.cardOpen ? 1 : 0
            scale: root.cardOpen ? 1.0 : 0.94
            transform: Translate {
                y: root.cardOpen ? 0 : -10
                Behavior on y { NumberAnimation { duration: root.cardOpen ? 300 : 220; easing.type: Easing.OutCubic } }
            }
            Behavior on opacity { NumberAnimation { duration: root.cardOpen ? 260 : 200; easing.type: Easing.OutCubic } }
            Behavior on scale { NumberAnimation { duration: root.cardOpen ? 300 : 220; easing.type: Easing.OutCubic } }

            // Progress Pill
            Rectangle {
                visible: root.cachedValue !== null
                width: Math.max(180, actionsIsland.visible ? actionsIsland.width : 180)
                height: 25 // 8px*2 pad + 5px bar + 2px*2 border
                radius: 12
                color: Theme.surfaceBar
                border.width: 2
                border.color: Theme.borderSubtle

                Rectangle {
                    x: 14
                    y: (parent.height - 5) / 2
                    width: parent.width - 28
                    height: 5
                    radius: 3
                    color: Qt.rgba(1, 1, 1, 0.14)

                    Rectangle {
                        id: progressFill
                        readonly property real targetFrac: root.cachedValue !== null ? Math.max(0, Math.min(1, Number(root.cachedValue) / 100)) : 0
                        property real displayFrac: targetFrac
                        onTargetFracChanged: {
                            if (!root.visible) displayFrac = targetFrac;
                        }
                        FrameAnimation {
                            running: root.visible && Math.abs(progressFill.targetFrac - progressFill.displayFrac) >= 0.002
                            onTriggered: {
                                const dt = Math.min(0.05, Math.max(0.001, frameTime));
                                const diff = progressFill.targetFrac - progressFill.displayFrac;
                                if (Math.abs(diff) < 0.002) {
                                    progressFill.displayFrac = progressFill.targetFrac;
                                } else {
                                    progressFill.displayFrac += diff * (1 - Math.exp(-dt * 24.0));
                                }
                            }
                        }
                        width: parent.width * displayFrac
                        height: parent.height
                        radius: 3
                        color: Theme.textMain
                    }
                }
            }

            // Actions Island (visible if value + actions)
            Rectangle {
                id: actionsIsland
                visible: root.cachedActions.length > 0
                anchors.right: parent.right
                height: 36 // 26px + 3px*2 pad + 2px*2 border
                width: actIslandRow.implicitWidth + 10
                radius: Theme.radiusBar
                color: islandHover.hovered ? Theme.surfaceBarHover : Theme.surfaceBar
                border.width: 2
                border.color: islandHover.hovered ? Theme.borderActive : Theme.borderSubtle

                Behavior on color { ColorAnimation { duration: 240; easing.type: Easing.OutCubic } }
                Behavior on border.color { ColorAnimation { duration: 240; easing.type: Easing.OutCubic } }

                HoverHandler { id: islandHover }

                Row {
                    id: actIslandRow
                    anchors.centerIn: parent
                    spacing: 2

                    Repeater {
                        model: root.cachedActions
                        delegate: Rectangle {
                            id: actBtn
                            required property var modelData
                            height: 26
                            width: actText.implicitWidth + 24
                            radius: 11
                            color: actBtnMouse.pressed
                                ? Theme.rgba(Theme.accentActive, 0.24)
                                : (actBtnMouse.containsMouse ? Qt.rgba(1, 1, 1, 0.08) : "transparent")
                            scale: actBtnMouse.pressed ? 0.96 : 1.0
                            Behavior on color { ColorAnimation { duration: 180 } }

                            Text {
                                id: actText
                                anchors.centerIn: parent
                                text: actBtn.modelData.label || ""
                                font.family: Theme.fontUi
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                color: (actBtnMouse.containsMouse || actBtnMouse.pressed) ? "#ffffff" : Theme.rgba(Theme.textMain, 0.88)
                            }

                            MouseArea {
                                id: actBtnMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onContainsMouseChanged: {
                                    root._hoveredActCount = Math.max(0, root._hoveredActCount + (containsMouse ? 1 : -1));
                                }
                                Component.onDestruction: {
                                    if (containsMouse) root._hoveredActCount = Math.max(0, root._hoveredActCount - 1);
                                }
                                onClicked: {
                                    if (root.cachedNotifId >= 0) {
                                        NotificationService.invokeAction(root.cachedNotifId, actBtn.modelData.id);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
