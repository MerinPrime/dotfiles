pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Widgets
import "../.."
import "../../services"
import "../common"

Item {
    id: root

    property string connector: ""
    property int monitorWidth: 3440

    readonly property var topItem: NotificationService.popupList.length > 0 ? NotificationService.popupList[0] : null
    readonly property bool hasNotifications: topItem !== null
    readonly property bool isExpanded: NotificationService.isPillExpanded
        && (NotificationService.anchorConnector === "" || NotificationService.anchorConnector === connector)
    readonly property int extraCount: Math.max(0, NotificationService.popupList.length - 1)

    property var cachedTop: null
    onTopItemChanged: {
        if (topItem) {
            cachedTop = topItem;
        } else {
            clearCacheTimer.restart();
        }
    }

    Timer {
        id: clearCacheTimer
        interval: 300
        repeat: false
        onTriggered: {
            if (!root.hasNotifications) root.cachedTop = null;
        }
    }

    readonly property var displayNotif: topItem || cachedTop
    readonly property string summaryText: displayNotif ? (displayNotif.summary || displayNotif.appName || "Notification").replace(/\s+/g, " ").trim() : ""
    readonly property string bodyText: displayNotif ? (displayNotif.body || "").replace(/\s+/g, " ").trim() : ""
    readonly property string rawIconSrc: {
        if (!displayNotif) return "";
        const img = displayNotif.image || "";
        if (img.indexOf("image://icon/") === 0) {
            const inner = img.slice("image://icon/".length);
            if (inner.length > 0) return inner;
        } else if (img.length > 0) {
            return img;
        }
        const appIc = displayNotif.appIcon || "";
        if (appIc.indexOf("image://icon/") === 0) {
            return appIc.slice("image://icon/".length);
        }
        return appIc;
    }
    readonly property bool isImageUrlCandidate: rawIconSrc.indexOf("/") === 0 || rawIconSrc.indexOf("file://") === 0 || rawIconSrc.indexOf("image://") === 0
    readonly property bool isImageIcon: isImageUrlCandidate && notifImg.status === Image.Ready
    readonly property bool hasThemeIcon: !isImageUrlCandidate && rawIconSrc.length > 0 && Quickshell.iconPath(rawIconSrc, true) !== ""
    readonly property bool isSymbolicThemeIcon: hasThemeIcon && rawIconSrc.indexOf("-symbolic") !== -1
    readonly property bool useFallbackNotifIcon: !isImageIcon && !hasThemeIcon
    property int _hoveredActCount: 0
    readonly property bool anyPillHovered: pillHover.hovered || _hoveredActCount > 0

    onAnyPillHoveredChanged: {
        if (anyPillHovered) root.syncAnchor();
        NotificationService.setPillHovered(anyPillHovered);
    }

    onShowInlineActionsChanged: {
        if (!showInlineActions) _hoveredActCount = 0;
    }
    readonly property var inlineActions: {
        if (!displayNotif || !displayNotif.actions) return [];
        const res = [];
        for (let i = 0; i < displayNotif.actions.length; i++) {
            const a = displayNotif.actions[i];
            if (a && a.id !== "default") res.push(a);
        }
        return res;
    }
    readonly property bool showInlineActions: isExpanded && inlineActions.length > 0

    readonly property real desiredTextW: {
        let w = summaryMetrics.implicitWidth;
        if (bodyText.length > 0) {
            w += 6 + bodyMetrics.implicitWidth;
        }
        const cappedFull = Math.min(640, Math.max(40, w + 4));
        return isExpanded ? cappedFull : Math.min(cappedFull, 340);
    }

    // Hidden measurement labels
    Text {
        id: summaryMetrics
        visible: false
        text: root.summaryText
        font.family: Theme.fontUi
        font.pixelSize: 12
        font.weight: Font.DemiBold
    }
    Text {
        id: bodyMetrics
        visible: false
        text: "·  " + root.bodyText
        font.family: Theme.fontUi
        font.pixelSize: 12
        font.weight: Font.Normal
    }

    property real revealFactor: hasNotifications ? 1.0 : 0.0
    Behavior on revealFactor {
        NumberAnimation { duration: 280; easing.type: Easing.OutCubic }
    }

    implicitHeight: 38
    height: 38
    clip: true
    implicitWidth: Math.round(pillBox.implicitWidth * revealFactor)
    width: implicitWidth
    visible: revealFactor > 0.005 || hasNotifications

    function syncAnchor() {
        if (!anyPillHovered) return;
        const winItem = root.Window.contentItem;
        if (!winItem) return;
        const pos = root.mapToItem(winItem, root.width, 0);
        const rightMargin = Math.max(24, Math.round(monitorWidth - pos.x));
        NotificationService.setAnchor(rightMargin, connector);
    }

    Rectangle {
        id: pillBox
        anchors.verticalCenter: parent.verticalCenter
        anchors.left: parent.left
        height: 38
        implicitWidth: innerRow.implicitWidth + 20 // 8px*2 padding + 2px*2 border
        width: implicitWidth
        onWidthChanged: if (root.anyPillHovered) Qt.callLater(root.syncAnchor)
        onXChanged: if (root.anyPillHovered) Qt.callLater(root.syncAnchor)
        radius: Theme.radiusBar
        color: root.anyPillHovered ? Theme.surfaceBarHover : Theme.surfaceBar
        border.width: 2
        border.color: root.anyPillHovered ? Theme.borderActive : Theme.borderSubtle
        opacity: root.hasNotifications ? 1 : 0
        scale: root.hasNotifications ? 1.0 : 0.94

        Behavior on opacity { NumberAnimation { duration: 260; easing.type: Easing.OutCubic } }
        Behavior on scale { NumberAnimation { duration: 280; easing.type: Easing.OutCubic } }
        Behavior on color { ColorAnimation { duration: 240; easing.type: Easing.OutCubic } }
        Behavior on border.color { ColorAnimation { duration: 240; easing.type: Easing.OutCubic } }

        HoverHandler {
            id: pillHover
        }

        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
            cursorShape: Qt.PointingHandCursor
            onClicked: (ev) => {
                const top = root.topItem;
                if (!top) return;
                if (ev.button === Qt.RightButton) {
                    NotificationService.dismissNotification(top.id);
                } else if (ev.button === Qt.MiddleButton) {
                    NotificationService.dismissAll();
                } else {
                    NotificationService.activateNotification(top.id);
                }
            }
        }

        Row {
            id: innerRow
            anchors.centerIn: parent
            spacing: 8
            opacity: NotificationService.isSwapping ? 0 : 1
            Behavior on opacity { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }

            // Inline actions reveal
            Item {
                clip: true
                anchors.verticalCenter: parent.verticalCenter
                height: 26
                width: root.showInlineActions ? (actionsRow.implicitWidth + 2) : 0
                visible: width > 0.5
                Behavior on width { NumberAnimation { duration: 250; easing.type: Easing.OutCubic } }

                Row {
                    id: actionsRow
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 4

                    Repeater {
                        model: root.inlineActions
                        delegate: Rectangle {
                            id: actDelegate
                            required property var modelData
                            height: 26
                            width: actLbl.implicitWidth + 16
                            radius: 10
                            color: actMouse.containsMouse ? Theme.rgba(Theme.accentActive, 0.16) : Theme.rgba(Theme.accentActive, 0.08)
                            scale: actMouse.pressed ? 0.95 : 1.0
                            Behavior on color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }

                            Text {
                                id: actLbl
                                anchors.centerIn: parent
                                text: actDelegate.modelData.label || ""
                                font.family: Theme.fontUi
                                font.pixelSize: 12
                                font.weight: Font.DemiBold
                                color: actMouse.containsMouse ? "#ffffff" : Theme.rgba(Theme.textMain, 0.9)
                            }

                            MouseArea {
                                id: actMouse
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
                                    if (root.topItem) {
                                        NotificationService.invokeAction(root.topItem.id, actDelegate.modelData.id);
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // App / Notification Icon or Image
            ClippingRectangle {
                visible: root.isImageIcon
                anchors.verticalCenter: parent.verticalCenter
                width: 16
                height: 16
                radius: 4
                color: "transparent"

                Image {
                    id: notifImg
                    anchors.fill: parent
                    source: root.isImageUrlCandidate ? (root.rawIconSrc.indexOf("://") >= 0 ? root.rawIconSrc : ("file://" + root.rawIconSrc)) : ""
                    fillMode: Image.PreserveAspectCrop
                    smooth: true
                    asynchronous: true
                }
            }

            TintedIcon {
                visible: !root.isImageIcon
                anchors.verticalCenter: parent.verticalCenter
                size: 15
                iconSource: root.useFallbackNotifIcon ? "/usr/share/icons/Papirus-Dark/16x16/actions/preferences-desktop-notification.svg" : ""
                iconName: root.useFallbackNotifIcon ? "" : root.rawIconSrc
                tinted: root.useFallbackNotifIcon || root.isSymbolicThemeIcon
                tintColor: Theme.textMain
            }

            // Animated text viewport
            Item {
                id: textViewport
                anchors.verticalCenter: parent.verticalCenter
                height: 20
                clip: true
                width: Math.max(24, Math.round(root.desiredTextW))
                Behavior on width { NumberAnimation { duration: 250; easing.type: Easing.OutCubic } }

                Row {
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 6

                    Text {
                        id: summaryTxt
                        width: Math.min(summaryMetrics.implicitWidth, textViewport.width)
                        text: root.summaryText
                        font.family: Theme.fontUi
                        font.pixelSize: 12
                        font.weight: Font.DemiBold
                        color: Theme.textMain
                        elide: Text.ElideRight
                        maximumLineCount: 1
                    }

                    Text {
                        visible: root.bodyText.length > 0 && (textViewport.width - summaryTxt.width - 6) > 8
                        width: Math.max(0, textViewport.width - summaryTxt.width - 6)
                        text: "·  " + root.bodyText
                        font.family: Theme.fontUi
                        font.pixelSize: 12
                        font.weight: Font.Normal
                        color: Theme.rgba(Theme.textMuted, 0.72)
                        elide: Text.ElideRight
                        maximumLineCount: 1
                    }
                }
            }

            // Extra count badge
            Rectangle {
                visible: root.extraCount > 0
                anchors.verticalCenter: parent.verticalCenter
                height: countTxt.implicitHeight + 2
                width: countTxt.implicitWidth + 12
                radius: height / 2
                color: Theme.rgba(Theme.accentActive, 0.16)

                Text {
                    id: countTxt
                    anchors.centerIn: parent
                    text: "+" + root.extraCount
                    font.family: Theme.fontMono
                    font.pixelSize: 11
                    font.weight: Font.DemiBold
                    color: Theme.accentActive
                }
            }

            // Expire meter
            VerticalMeter {
                anchors.verticalCenter: parent.verticalCenter
                value: NotificationService.expireProgress
                shrinkToZero: true
                smoothIncrease: true
                fillColor: Qt.rgba(180 / 255, 62 / 255, 78 / 255, 0.55)
                highFillColor: Qt.rgba(180 / 255, 62 / 255, 78 / 255, 0.55)
            }
        }
    }
}
