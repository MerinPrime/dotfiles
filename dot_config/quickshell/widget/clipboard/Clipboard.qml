pragma ComponentBehavior: Bound
import QtQuick
import Quickshell.Widgets
import "../.."
import "../../services"
import "../launcher"

BaseLauncher {
    id: root

    property var previewWindow: null

    modalName: "clipboard"
    inputLocked: Boolean(previewWindow && previewWindow.zoomed)
    placeholder: "Filter clipboard..."
    searchIcon: "edit-paste-symbolic"
    emptyIcon: "edit-paste-symbolic"
    emptyTitle: "Clipboard is empty"
    emptySubtitle: "Copy text or images to see them here"

    itemsModel: {
        const q = (root.query || "").trim().toLowerCase();
        const all = ClipboardService.items || [];
        if (!q) return all.slice(0, 50);
        const res = [];
        for (let i = 0; i < all.length && res.length < 50; i++) {
            if (all[i].text.toLowerCase().indexOf(q) !== -1) {
                res.push(all[i]);
            }
        }
        return res;
    }

    keyInterceptFn: (ev, curItem) => {
        if (ev.key === Qt.Key_Tab || ev.key === Qt.Key_Backtab) {
            if (previewWindow && curItem && curItem.isImage) {
                previewWindow.toggleZoom();
            }
            return true;
        }
        if (ev.key === Qt.Key_Escape && previewWindow && previewWindow.zoomed) {
            previewWindow.setZoom(false);
            return true;
        }
        return false;
    }

    onOpened: ClipboardService.refresh()
    onLaunched: (item) => {
        if (item) ClipboardService.copyItem(item.id);
    }
    onSelectionChanged: (item, open) => {
        if (previewWindow) {
            previewWindow.updatePreview(item, open);
        }
    }

    rowDelegate: Component {
        Rectangle {
            id: clipRow
            property var itemData: null
            property int itemIndex: 0
            property var launcherRef: null

            readonly property bool isSelected: launcherRef && launcherRef.selectedIndex === itemIndex
            readonly property bool isImg: Boolean(itemData && itemData.isImage)
            readonly property int thumbW: isImg ? ClipboardService.computeThumbWidth(itemData.resolution, 44) : 44
            property string thumbPath: ""

            function syncThumb() {
                if (!isImg || !itemData) { thumbPath = ""; return; }
                const cached = ClipboardService.cachedPathFor(itemData);
                if (cached) {
                    thumbPath = cached;
                } else {
                    thumbPath = "";
                    ClipboardService.ensureCachedImage(itemData);
                }
            }

            onItemDataChanged: syncThumb()
            Component.onCompleted: syncThumb()

            Connections {
                target: ClipboardService
                function onImageDecoded(decodedId, filePath) {
                    if (clipRow.itemData && String(clipRow.itemData.id) === String(decodedId)) {
                        clipRow.thumbPath = filePath;
                    }
                }
            }

            width: parent ? parent.width : 492
            height: 64
            radius: Theme.radiusControl
            color: isSelected ? Theme.rgba(Theme.accentActive, 0.12) : "transparent"
            border.width: 2
            border.color: isSelected ? Theme.rgba(Theme.accentActive, 0.28) : "transparent"

            Behavior on color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }
            Behavior on border.color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }

            // Text row
            Text {
                visible: !clipRow.isImg
                anchors.verticalCenter: parent.verticalCenter
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.leftMargin: 14
                anchors.rightMargin: 14
                text: clipRow.itemData ? (clipRow.itemData.text || "") : ""
                font.family: Theme.fontUi
                font.pixelSize: 14
                font.weight: clipRow.isSelected ? Font.DemiBold : Font.Medium
                color: clipRow.isSelected ? "#ffffff" : Theme.rgba(Theme.textMain, 0.8)
                elide: Text.ElideRight
                maximumLineCount: 1
            }

            // Image row
            Row {
                visible: clipRow.isImg
                anchors.fill: parent
                anchors.leftMargin: 14
                anchors.rightMargin: 14
                spacing: 12

                ClippingRectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: clipRow.thumbW
                    height: 44
                    radius: 8
                    color: Qt.rgba(1, 1, 1, 0.04)

                    Image {
                        anchors.fill: parent
                        source: clipRow.thumbPath !== "" ? ("file://" + clipRow.thumbPath) : ""
                        sourceSize: Qt.size(160, 88)
                        fillMode: Image.PreserveAspectCrop
                        asynchronous: true
                        smooth: true
                        visible: clipRow.thumbPath !== ""
                    }
                }

                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - clipRow.thumbW - 12
                    spacing: 2

                    Text {
                        width: parent.width
                        text: clipRow.itemData ? ((clipRow.itemData.format || "Image") + " Image") : "Image"
                        font.family: Theme.fontUi
                        font.pixelSize: 14
                        font.weight: clipRow.isSelected ? Font.DemiBold : Font.Medium
                        color: clipRow.isSelected ? "#ffffff" : Theme.rgba(Theme.textMain, 0.8)
                        elide: Text.ElideRight
                        maximumLineCount: 1
                    }

                    Text {
                        width: parent.width
                        text: clipRow.itemData
                            ? ((clipRow.itemData.resolution || "") + " • " + (clipRow.itemData.sizeLabel || ""))
                            : ""
                        font.family: Theme.fontUi
                        font.pixelSize: 12
                        font.weight: Font.Normal
                        color: clipRow.isSelected ? Theme.rgba(Theme.textMain, 0.75) : Theme.rgba(Theme.textMuted, 0.55)
                        elide: Text.ElideRight
                        maximumLineCount: 1
                    }
                }
            }

            MouseArea {
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onPositionChanged: {
                    if (clipRow.launcherRef) clipRow.launcherRef.handlePointerSelect(clipRow.itemIndex);
                }
                onEntered: {
                    if (clipRow.launcherRef) clipRow.launcherRef.handlePointerSelect(clipRow.itemIndex);
                }
                onClicked: {
                    if (clipRow.launcherRef && clipRow.itemData) clipRow.launcherRef.triggerLaunch(clipRow.itemData);
                }
            }
        }
    }
}
