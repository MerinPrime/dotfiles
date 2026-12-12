pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import "../.."
import "../../services"
import "../common"

PanelWindow {
    id: root

    property string modalName: "launcher"
    property string placeholder: "Search..."
    property string searchIcon: "system-search-symbolic"
    property string emptyIcon: "edit-find-symbolic"
    property string emptyTitle: "No items found"
    property string emptySubtitle: ""
    property int cardWidth: 520
    property int scrollMaxHeight: 340
    property var itemsModel: []
    property Component rowDelegate: null
    property bool inputLocked: false

    onInputLockedChanged: {
        if (!isOpen) return;
        if (inputLocked) {
            outerBox.forceActiveFocus();
        } else {
            Qt.callLater(() => {
                if (root.isOpen && !root.inputLocked) {
                    searchInput.forceActiveFocus();
                    pauseCaretBlink();
                }
            });
        }
    }

    signal opened()
    signal launched(var item)
    signal selectionChanged(var item, bool isOpen)
    // Optional intercept function: returns true if handled
    property var keyInterceptFn: null

    readonly property bool isOpen: ModalService.activeModal === modalName
    property string query: ""
    property int selectedIndex: 0
    property int topMarginVal: Math.max(100, Math.round((HyprlandService.focusedMonitorHeight - 428) / 2))

    // Pointer hover guard (>1.5px motion, 80ms idle reset)
    property real _lastMouseX: -1
    property real _lastMouseY: -1
    property bool _mouseMoved: false

    // Animated caret & search icon feedback
    property bool _caretSolid: false
    property int _iconAnimState: 0 // 0=normal, 1=pulse, -1=shrink
    property string _prevQuery: ""
    property int _nextCharUid: 1
    property real _caretTargetX: 0

    ListModel { id: typedModel }

    function syncTypedChars(nextText) {
        const activeIndices = [];
        let prevText = "";
        for (let i = 0; i < typedModel.count; i++) {
            const it = typedModel.get(i);
            if (!it.exiting) {
                activeIndices.push(i);
                prevText += it.ch;
            }
        }

        let start = 0;
        while (start < prevText.length && start < nextText.length && prevText[start] === nextText[start]) {
            start++;
        }

        let endPrev = prevText.length - 1;
        let endNext = nextText.length - 1;
        while (endPrev >= start && endNext >= start && prevText[endPrev] === nextText[endNext]) {
            endPrev--;
            endNext--;
        }

        const removeCount = Math.max(0, endPrev - start + 1);
        const animateExit = removeCount > 0 && removeCount <= 4 && nextText.length > 0;
        if (removeCount > 0) {
            for (let k = endPrev; k >= start; k--) {
                const mIdx = activeIndices[k];
                if (animateExit) {
                    typedModel.setProperty(mIdx, "selected", false);
                    typedModel.setProperty(mIdx, "exiting", true);
                } else {
                    typedModel.remove(mIdx, 1);
                }
            }
        }

        // Recompute insertion model index after removals
        let insertModelIdx = typedModel.count;
        let seenActive = 0;
        for (let i = 0; i < typedModel.count; i++) {
            if (!typedModel.get(i).exiting) {
                if (seenActive === start) {
                    insertModelIdx = i;
                    break;
                }
                seenActive++;
            }
        }
        if (seenActive < start) insertModelIdx = typedModel.count;

        for (let i = start; i <= endNext; i++) {
            typedModel.insert(insertModelIdx, {
                uid: _nextCharUid++,
                ch: nextText[i],
                exiting: false,
                selected: false
            });
            insertModelIdx++;
        }

        updateSelectionVisuals();
        Qt.callLater(updateCaretPos);
    }

    function removeExitingCharByUid(uid) {
        for (let i = 0; i < typedModel.count; i++) {
            const it = typedModel.get(i);
            if (it.uid === uid && it.exiting) {
                typedModel.remove(i, 1);
                break;
            }
        }
        Qt.callLater(updateCaretPos);
    }

    function updateSelectionVisuals() {
        const s = Math.min(searchInput.selectionStart, searchInput.selectionEnd);
        const e = Math.max(searchInput.selectionStart, searchInput.selectionEnd);
        const hasSel = e > s;
        let activeIdx = 0;
        for (let i = 0; i < typedModel.count; i++) {
            const it = typedModel.get(i);
            if (!it.exiting) {
                const sel = hasSel && activeIdx >= s && activeIdx < e;
                if (it.selected !== sel) typedModel.setProperty(i, "selected", sel);
                activeIdx++;
            }
        }
    }

    function updateCaretPos() {
        const pos = searchInput.cursorPosition;
        if (pos <= 0) {
            _caretTargetX = 0;
            return;
        }
        let x = 0;
        let activeSeen = 0;
        for (let i = 0; i < typedRepeater.count && i < typedModel.count; i++) {
            const m = typedModel.get(i);
            const item = typedRepeater.itemAt(i);
            if (m.exiting) {
                if (item) x += item.width;
                continue;
            }
            if (item) {
                x += item.charW;
            }
            activeSeen++;
            if (activeSeen >= pos) break;
        }
        _caretTargetX = x;
    }

    property real curScrollH: scrollMaxHeight
    readonly property int targetScrollH: {
        const c = itemsModel ? itemsModel.length : 0;
        if (c <= 0) return 180;
        const rows = Math.min(5, c);
        return Math.min(scrollMaxHeight, rows * 64 + Math.max(0, rows - 1) * 5);
    }

    FrameAnimation {
        running: root.isOpen && Math.abs(root.targetScrollH - root.curScrollH) >= 0.75
        onTriggered: {
            const dt = Math.min(0.05, Math.max(0.001, frameTime));
            const diff = root.targetScrollH - root.curScrollH;
            if (Math.abs(diff) < 0.75) {
                root.curScrollH = root.targetScrollH;
            } else {
                root.curScrollH += diff * (1 - Math.exp(-dt * 18.0));
            }
        }
    }

    screen: {
        const mons = Quickshell.screens;
        const target = ModalService.modalMonitor || HyprlandService.focusedMonitorName;
        for (let i = 0; i < mons.length; i++) {
            if (mons[i].name === target) return mons[i];
        }
        return mons.length > 0 ? mons[0] : null;
    }

    visible: isOpen && ModalService.modalVisibleOnMonitor
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    margins.top: topMarginVal
    implicitWidth: cardWidth
    implicitHeight: scrollMaxHeight + 90

    anchors {
        top: true
    }

    WlrLayershell.namespace: "qs-launcher"
    property bool _rearmingFocus: false

    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: (isOpen && !_rearmingFocus)
        ? (ModalService.modalFocusedContext ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.OnDemand)
        : WlrKeyboardFocus.None

    Timer {
        id: rearmFocusTimer
        interval: 50
        repeat: false
        onTriggered: {
            root._rearmingFocus = false;
            postRearmFocusTimer.restart();
        }
    }

    Timer {
        id: postRearmFocusTimer
        interval: 30
        repeat: false
        onTriggered: {
            if (root.isOpen && ModalService.modalFocusedContext && !root.inputLocked) {
                searchInput.forceActiveFocus();
                pauseCaretBlink();
            }
        }
    }

    Connections {
        target: HyprlandService
        function onExternalLayerClosed() {
            if (root.isOpen && ModalService.modalFocusedContext) {
                root._rearmingFocus = true;
                rearmFocusTimer.restart();
            }
        }
    }

    Connections {
        target: ModalService
        function onModalFocusedContextChanged() {
            if (root.isOpen && ModalService.modalFocusedContext && !root.inputLocked) {
                Qt.callLater(() => {
                    if (root.isOpen && ModalService.modalFocusedContext && !root.inputLocked) {
                        searchInput.forceActiveFocus();
                        pauseCaretBlink();
                    }
                });
            }
        }
    }

    Timer {
        id: mouseIdleTimer
        interval: 80
        repeat: false
        onTriggered: root._mouseMoved = false
    }

    Timer {
        id: caretBlinkPauseTimer
        interval: 450
        repeat: false
        onTriggered: root._caretSolid = false
    }

    Timer {
        id: iconResetTimer
        interval: 100
        repeat: false
        onTriggered: root._iconAnimState = 0
    }

    function pauseCaretBlink() {
        _caretSolid = true;
        caretBlinkPauseTimer.restart();
    }

    function updateSelectionNotification() {
        const item = (itemsModel && selectedIndex >= 0 && selectedIndex < itemsModel.length)
            ? itemsModel[selectedIndex]
            : null;
        selectionChanged(item, isOpen);
    }

    onItemsModelChanged: {
        if (selectedIndex >= itemsModel.length) {
            selectedIndex = Math.max(0, itemsModel.length - 1);
        }
        if (isOpen) {
            listView.positionViewAtIndex(selectedIndex, ListView.Contain);
            updateSelectionNotification();
        }
    }

    onSelectedIndexChanged: {
        if (isOpen) {
            listView.positionViewAtIndex(selectedIndex, ListView.Contain);
            updateSelectionNotification();
        }
    }

    onIsOpenChanged: {
        if (isOpen) {
            topMarginVal = Math.max(100, Math.round((HyprlandService.focusedMonitorHeight - 428) / 2));
            query = "";
            _prevQuery = "";
            typedModel.clear();
            _caretTargetX = 0;
            searchInput.text = "";
            selectedIndex = 0;
            _mouseMoved = false;
            _lastMouseX = -1;
            _lastMouseY = -1;
            opened();
            curScrollH = targetScrollH;
            listView.contentY = 0;
            Qt.callLater(() => {
                searchInput.forceActiveFocus();
                pauseCaretBlink();
                updateSelectionNotification();
            });
        } else {
            selectionChanged(null, false);
        }
    }

    function handlePointerSelect(idx) {
        if (!_mouseMoved) return;
        selectedIndex = idx;
    }

    function triggerLaunch(item) {
        if (!item) return;
        launched(item);
        ModalService.closeModal(modalName);
    }

    function handleNavKey(ev) {
        const list = root.itemsModel || [];
        const curItem = (root.selectedIndex >= 0 && root.selectedIndex < list.length)
            ? list[root.selectedIndex]
            : null;
        if (root.keyInterceptFn && root.keyInterceptFn(ev, curItem)) {
            ev.accepted = true;
            return true;
        }
        if (ev.key === Qt.Key_Escape) {
            ModalService.closeModal(root.modalName);
            ev.accepted = true;
            return true;
        }
        if (ev.key === Qt.Key_Down) {
            if (list.length > 0) {
                root.selectedIndex = Math.min(root.selectedIndex + 1, list.length - 1);
            }
            ev.accepted = true;
            return true;
        }
        if (ev.key === Qt.Key_Up) {
            if (list.length > 0) {
                root.selectedIndex = Math.max(root.selectedIndex - 1, 0);
            }
            ev.accepted = true;
            return true;
        }
        if (ev.key === Qt.Key_Tab || ev.key === Qt.Key_Backtab) {
            ev.accepted = true;
            return true;
        }
        if (ev.key === Qt.Key_Return || ev.key === Qt.Key_Enter) {
            const target = curItem || (list.length > 0 ? list[0] : null);
            if (target) root.triggerLaunch(target);
            ev.accepted = true;
            return true;
        }
        return false;
    }

    // Close if user clicks transparent area below shrunk outerBox
    MouseArea {
        anchors.fill: parent
        onClicked: ModalService.closeModal(root.modalName)
    }

    Rectangle {
        id: outerBox
        anchors.top: parent.top
        anchors.left: parent.left
        width: root.cardWidth
        height: 28 + inputWrap.height + 12 + scrollContainer.height
        radius: Theme.radiusPopup
        color: Theme.surfacePopup
        border.width: 2
        border.color: Theme.borderSubtle

        Keys.onPressed: (ev) => {
            root.handleNavKey(ev);
            if (root.inputLocked) ev.accepted = true;
        }

        HoverHandler {
            onPointChanged: {
                const px = point.position.x;
                const py = point.position.y;
                if (root._lastMouseX >= 0 && root._lastMouseY >= 0) {
                    if (Math.abs(px - root._lastMouseX) > 1.5 || Math.abs(py - root._lastMouseY) > 1.5) {
                        root._mouseMoved = true;
                        mouseIdleTimer.restart();
                    }
                }
                root._lastMouseX = px;
                root._lastMouseY = py;
            }
        }

        Column {
            x: 14
            y: 14
            width: root.cardWidth - 28
            spacing: 12

            // Search Input Box
            Rectangle {
                id: inputWrap
                width: parent.width
                height: 46 // 24px line + 9px*2 padding + 2px*2 border
                radius: Theme.radiusControl
                color: Qt.rgba(1, 1, 1, 0.055)
                border.width: 2
                border.color: (!root.inputLocked && searchInput.activeFocus) ? Theme.rgba(Theme.accentActive, 0.45) : Theme.borderControl
                opacity: root.inputLocked ? 0.65 : 1.0
                Behavior on border.color { ColorAnimation { duration: 160; easing.type: Easing.OutCubic } }
                Behavior on opacity { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }

                MouseArea {
                    anchors.fill: parent
                    cursorShape: root.inputLocked ? Qt.ArrowCursor : Qt.IBeamCursor
                    onClicked: {
                        if (!root.inputLocked) searchInput.forceActiveFocus();
                    }
                }

                Row {
                    anchors.fill: parent
                    anchors.leftMargin: 14
                    anchors.rightMargin: 14
                    spacing: 10

                    TintedIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        iconName: root.searchIcon
                        size: 16
                        tintColor: root._iconAnimState === -1 ? Theme.rgba(Theme.accentActive, 0.75) : Theme.accentActive
                        scale: root._iconAnimState === 1 ? 1.12 : (root._iconAnimState === -1 ? 0.86 : 1.0)
                        Behavior on scale { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
                    }

                    Item {
                        id: inputClip
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width - 26
                        height: 24
                        clip: true

                        readonly property real scrollOffsetX: Math.max(0, root._caretTargetX - (width - 4))

                        // Placeholder
                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            text: root.placeholder
                            opacity: searchInput.text.length === 0 ? 1.0 : 0.0
                            Behavior on opacity { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
                            font.family: Theme.fontUi
                            font.pixelSize: 14
                            font.weight: Font.Medium
                            color: Theme.rgba(Theme.textMain, 0.45)
                        }

                        // Shared viewport for animated text + caret so horizontal scroll moves both in lockstep
                        Item {
                            id: typedViewport
                            x: -inputClip.scrollOffsetX
                            y: 0
                            width: Math.max(inputClip.width, typedRow.implicitWidth + 8)
                            height: parent.height

                            Behavior on x { NumberAnimation { duration: 80; easing.type: Easing.OutCubic } }

                            // Per-character animated text layer
                            Row {
                                id: typedRow
                                anchors.verticalCenter: parent.verticalCenter
                                spacing: 0

                                Repeater {
                                    id: typedRepeater
                                    model: typedModel

                                    delegate: Item {
                                        id: charSlot
                                        required property int uid
                                        required property string ch
                                        required property bool exiting
                                        required property bool selected

                                        readonly property real charW: chTxt.implicitWidth
                                        property real enterProgress: 0.0
                                        property real exitProgress: 0.0
                                        property color animColor: Theme.accentActive

                                        Component.onCompleted: {
                                            enterAnim.start();
                                            colorAnim.start();
                                        }

                                        NumberAnimation {
                                            id: enterAnim
                                            target: charSlot
                                            property: "enterProgress"
                                            from: 0.0
                                            to: 1.0
                                            duration: 145
                                            easing.type: Easing.OutCubic
                                        }

                                        ColorAnimation {
                                            id: colorAnim
                                            target: charSlot
                                            property: "animColor"
                                            from: Theme.accentActive
                                            to: Theme.textMain
                                            duration: 180
                                            easing.type: Easing.OutCubic
                                        }

                                        onExitingChanged: {
                                            if (exiting) exitAnim.start();
                                        }

                                        NumberAnimation {
                                            id: exitAnim
                                            target: charSlot
                                            property: "exitProgress"
                                            from: 0.0
                                            to: 1.0
                                            duration: 110
                                            easing.type: Easing.OutCubic
                                            onFinished: root.removeExitingCharByUid(charSlot.uid)
                                        }

                                        width: exiting ? (charW * (1.0 - exitProgress)) : charW
                                        height: 24

                                        Rectangle {
                                            anchors.fill: parent
                                            visible: charSlot.selected && !charSlot.exiting
                                            color: Theme.rgba(Theme.accentActive, 0.28)
                                        }

                                        Text {
                                            id: chTxt
                                            anchors.centerIn: parent
                                            text: charSlot.ch
                                            textFormat: Text.PlainText
                                            renderType: Text.QtRendering
                                            font.family: Theme.fontUi
                                            font.pixelSize: 14
                                            font.weight: Font.Medium
                                            font.kerning: false
                                            font.hintingPreference: Font.PreferNoHinting
                                            color: charSlot.exiting
                                                ? Theme.accentActive
                                                : (charSlot.selected ? "#ffffff" : charSlot.animColor)
                                            opacity: charSlot.exiting ? (1.0 - charSlot.exitProgress) : charSlot.enterProgress
                                            scale: charSlot.exiting
                                                ? (1.0 - 0.22 * charSlot.exitProgress)
                                                : (0.88 + 0.12 * charSlot.enterProgress)
                                            transform: Translate {
                                                y: charSlot.exiting
                                                    ? (-4 * charSlot.exitProgress)
                                                    : ((1.0 - charSlot.enterProgress) * 4)
                                            }
                                        }
                                    }
                                }
                            }

                            // Smooth sliding caret
                            Rectangle {
                                id: smoothCaret
                                x: root._caretTargetX
                                anchors.verticalCenter: parent.verticalCenter
                                width: 2
                                height: 17
                                radius: 2
                                color: Theme.accentActive
                                visible: !root.inputLocked && searchInput.activeFocus
                                opacity: 1.0

                                Behavior on x { NumberAnimation { duration: 75; easing.type: Easing.OutCubic } }

                                Connections {
                                    target: root
                                    function on_CaretSolidChanged() {
                                        if (root._caretSolid) {
                                            caretBlinkAnim.stop();
                                            smoothCaret.opacity = 1.0;
                                        } else if (root.isOpen && !root.inputLocked && searchInput.activeFocus) {
                                            caretBlinkAnim.restart();
                                        }
                                    }
                                }

                                SequentialAnimation {
                                    id: caretBlinkAnim
                                    running: root.isOpen && !root.inputLocked && searchInput.activeFocus && !root._caretSolid
                                    loops: Animation.Infinite
                                    PauseAnimation { duration: 500 }
                                    NumberAnimation { target: smoothCaret; property: "opacity"; to: 0.0; duration: 110; easing.type: Easing.OutCubic }
                                    PauseAnimation { duration: 380 }
                                    NumberAnimation { target: smoothCaret; property: "opacity"; to: 1.0; duration: 110; easing.type: Easing.OutCubic }
                                }
                            }
                        }

                        // Hidden native TextInput for keyboard/selection/IME handling
                        TextInput {
                            id: searchInput
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width
                            height: 24
                            opacity: 0
                            verticalAlignment: TextInput.AlignVCenter
                            font.family: Theme.fontUi
                            font.pixelSize: 14
                            font.weight: Font.Medium
                            font.kerning: false
                            readOnly: root.inputLocked
                            activeFocusOnTab: false
                            cursorVisible: false
                            cursorDelegate: Item { width: 0; height: 0; visible: false }

                            onTextChanged: {
                                root.pauseCaretBlink();
                                if (text.length > root._prevQuery.length) {
                                    root._iconAnimState = 1;
                                    iconResetTimer.restart();
                                } else if (text.length < root._prevQuery.length) {
                                    root._iconAnimState = -1;
                                    iconResetTimer.restart();
                                }
                                root._prevQuery = text;
                                root.query = text;
                                root.selectedIndex = 0;
                                root._mouseMoved = false;
                                root.syncTypedChars(text);
                            }

                            onCursorPositionChanged: {
                                root.pauseCaretBlink();
                                Qt.callLater(root.updateCaretPos);
                            }

                            onSelectionStartChanged: root.updateSelectionVisuals()
                            onSelectionEndChanged: root.updateSelectionVisuals()

                            Keys.onPressed: (ev) => {
                                if (root.handleNavKey(ev)) return;
                                if (root.inputLocked) {
                                    ev.accepted = true;
                                }
                            }
                        }
                    }
                }
            }

            // Scroll / List Area
            Item {
                id: scrollContainer
                width: parent.width
                height: Math.round(root.curScrollH)
                clip: true

                // Empty State
                Column {
                    anchors.centerIn: parent
                    visible: !root.itemsModel || root.itemsModel.length === 0
                    spacing: 4
                    opacity: 0.7

                    TintedIcon {
                        anchors.horizontalCenter: parent.horizontalCenter
                        iconName: root.emptyIcon
                        size: 36
                        tintColor: Theme.rgba(Theme.textMuted, 0.45)
                    }
                    Item { width: 1; height: 4 }
                    Text {
                        anchors.horizontalCenter: parent.horizontalCenter
                        text: root.emptyTitle
                        font.family: Theme.fontUi
                        font.pixelSize: 14
                        font.weight: Font.DemiBold
                        color: Theme.textMain
                    }
                    Text {
                        anchors.horizontalCenter: parent.horizontalCenter
                        visible: root.emptySubtitle.length > 0
                        text: root.emptySubtitle
                        font.family: Theme.fontUi
                        font.pixelSize: 12
                        font.weight: Font.Normal
                        color: Theme.rgba(Theme.textMuted, 0.65)
                    }
                }

                ListView {
                    id: listView
                    anchors.fill: parent
                    visible: root.itemsModel && root.itemsModel.length > 0
                    model: root.itemsModel
                    spacing: 5
                    boundsBehavior: Flickable.StopAtBounds
                    clip: true
                    highlightMoveDuration: 150

                    // Smooth wheel scrolling
                    WheelHandler {
                        onWheel: (ev) => {
                            const dy = ev.angleDelta.y;
                            if (dy === 0) return;
                            const step = (dy / 120) * 130;
                            const maxY = Math.max(0, listView.contentHeight - listView.height);
                            scrollAnim.to = Math.max(0, Math.min(maxY, listView.contentY - step));
                            scrollAnim.restart();
                        }
                    }

                    NumberAnimation {
                        id: scrollAnim
                        target: listView
                        property: "contentY"
                        duration: 200
                        easing.type: Easing.OutCubic
                    }

                    delegate: Loader {
                        id: rowLoader
                        required property var modelData
                        required property int index
                        width: listView.width
                        height: 64
                        sourceComponent: root.rowDelegate
                        onLoaded: {
                            if (item) {
                                item["itemData"] = rowLoader.modelData;
                                item["itemIndex"] = rowLoader.index;
                                item["launcherRef"] = root;
                            }
                        }
                        onModelDataChanged: {
                            if (item) item["itemData"] = rowLoader.modelData;
                        }
                        onIndexChanged: {
                            if (item) item["itemIndex"] = rowLoader.index;
                        }
                    }
                }

            }
        }

        // Minimal 4px vertical scrollbar indicator in right gutter (matching AGS margin-right: -9px)
        Rectangle {
            id: scrollBar
            visible: listView.visible && listView.contentHeight > listView.height
            anchors.right: parent.right
            anchors.rightMargin: 6
            width: 4
            radius: 2
            color: sbHover.hovered ? Theme.rgba(Theme.accentActive, 0.65) : Qt.rgba(1, 1, 1, 0.12)
            Behavior on color { ColorAnimation { duration: 150 } }
            readonly property real ratio: listView.contentHeight > 0 ? Math.min(1, listView.height / listView.contentHeight) : 1
            height: Math.max(24, Math.round(scrollContainer.height * ratio))
            y: {
                const maxY = Math.max(1, listView.contentHeight - listView.height);
                const frac = Math.max(0, Math.min(1, listView.contentY / maxY));
                return 14 + scrollContainer.y + Math.round(frac * (scrollContainer.height - height));
            }
            HoverHandler { id: sbHover }
        }
    }
}
