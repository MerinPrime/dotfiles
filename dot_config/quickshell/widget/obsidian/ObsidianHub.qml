pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Hyprland
import "../.."
import "../../services"
import "../common"

PanelWindow {
    id: root

    readonly property bool isOpen: ModalService.activeModal === "obsidian"
    property string editingId: ""
    property bool cardOpenAnim: false
    property int topMarginVal: Math.max(100, Math.round((HyprlandService.focusedMonitorHeight - 698) / 2))

    readonly property var activeTodos: {
        const list = ObsidianService.todos || [];
        const res = [];
        for (let i = 0; i < list.length; i++) {
            if (!list[i].done) res.push(list[i]);
        }
        return res;
    }

    readonly property var doneTodos: {
        const list = ObsidianService.todos || [];
        const res = [];
        for (let i = 0; i < list.length; i++) {
            if (list[i].done) res.push(list[i]);
        }
        return res;
    }

    readonly property int activeCount: activeTodos.length

    property bool _caretSolid: false

    Timer {
        id: caretBlinkPauseTimer
        interval: 450
        repeat: false
        onTriggered: root._caretSolid = false
    }

    function pauseCaretBlink() {
        _caretSolid = true;
        caretBlinkPauseTimer.restart();
    }

    onIsOpenChanged: {
        if (isOpen) {
            topMarginVal = Math.max(100, Math.round((HyprlandService.focusedMonitorHeight - 698) / 2));
            editingId = "";
            captureEdit.text = "";
            ObsidianService.refresh();
            cardOpenAnim = true;
            Qt.callLater(() => {
                captureEdit.forceActiveFocus();
                pauseCaretBlink();
            });
        } else {
            cardOpenAnim = false;
            editingId = "";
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
    implicitWidth: 580
    implicitHeight: 700

    anchors {
        top: true
    }

    WlrLayershell.namespace: "qs-obsidian"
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
            if (root.isOpen && ModalService.modalFocusedContext && root.editingId === "") {
                captureEdit.forceActiveFocus();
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
            if (root.isOpen && ModalService.modalFocusedContext && root.editingId === "") {
                Qt.callLater(() => {
                    if (root.isOpen && ModalService.modalFocusedContext && root.editingId === "") {
                        captureEdit.forceActiveFocus();
                        pauseCaretBlink();
                    }
                });
            }
        }
    }

    function submitCapture() {
        const txt = captureEdit.text;
        if (!txt || !txt.trim()) return;
        ObsidianService.createTodo(txt);
        captureEdit.text = "";
    }

    // Down arrow in a text input: Qt's default handler does nothing when the
    // caret is already on the last line. Jump to the end of the text instead,
    // like a normal editor.
    function textEditDownKey(te, ev) {
        if (ev.key !== Qt.Key_Down) return false;
        // positionToRectangle(cursorPosition).y equals cursorRectangle.y, so
        // comparing the caret's line against the last line's y is exact.
        if (te.cursorRectangle.y >= te.positionToRectangle(te.length).y) {
            te.cursorPosition = te.length;
            ev.accepted = true;
            return true;
        }
        return false;
    }

    component TodoCard: Rectangle {
        id: todoCard
        property var todoItem: null
        readonly property bool isEditing: todoItem && root.editingId === todoItem.id
        readonly property bool isDone: Boolean(todoItem && todoItem.done)
        readonly property bool hasBody: Boolean(todoItem && todoItem.body && todoItem.body.trim().length > 0)

        width: todoCol.width
        height: cardInnerCol.implicitHeight
        radius: 12
        color: isEditing
            ? Qt.rgba(1, 1, 1, 0.06)
            : (cardHover.hovered ? Theme.surfaceControlHover : Theme.surfaceControl)
        border.width: 2
        border.color: isEditing
            ? Qt.rgba(1, 1, 1, 0.09)
            : (cardHover.hovered ? Theme.borderControl : "transparent")
        opacity: isDone ? 0.5 : 1.0

        Behavior on color { ColorAnimation { duration: 160 } }
        Behavior on border.color { ColorAnimation { duration: 160 } }
        Behavior on opacity { NumberAnimation { duration: 220 } }

        HoverHandler {
            id: cardHover
            cursorShape: todoCard.isEditing ? Qt.ArrowCursor : Qt.PointingHandCursor
        }

        function beginEdit() {
            if (!todoItem) return;
            titleInput.text = todoItem.text || "";
            bodyEdit.text = todoItem.body || "";
            root.editingId = todoItem.id;
            Qt.callLater(() => titleInput.forceActiveFocus());
        }

        function saveEdit() {
            if (!todoItem) return;
            ObsidianService.updateTodo(todoItem, titleInput.text, bodyEdit.text);
            root.editingId = "";
            captureEdit.forceActiveFocus();
        }

        function cancelEdit() {
            root.editingId = "";
            if (todoItem) {
                titleInput.text = todoItem.text || "";
                bodyEdit.text = todoItem.body || "";
            }
            captureEdit.forceActiveFocus();
        }

        MouseArea {
            anchors.fill: parent
            enabled: !todoCard.isEditing
            cursorShape: todoCard.isEditing ? Qt.ArrowCursor : Qt.PointingHandCursor
            onClicked: todoCard.beginEdit()
        }

        onIsEditingChanged: {
            if (!isEditing) return;
            // Scroll the list down by the exact amount the card grows when it
            // expands, so the edited card stays visually in place while it
            // gets taller. The height targets use the same expressions as the
            // animated descReveal/btnsReveal, since reading .height here
            // would still return pre-expansion values.
            const descTarget = todoCard.hasBody
                ? Math.max(44, bodyEdit.contentHeight + 12) - Math.max(20, bodyEdit.contentHeight)
                : Math.max(44, bodyEdit.contentHeight + 12) + 7;
            const grewBy = descTarget + (editBtnsRow.height + 12);
            const maxY = Math.max(0, todoScroll.contentHeight - todoScroll.height) + grewBy;
            todoScrollAnim.to = Math.max(0, Math.min(maxY, todoScroll.contentY + grewBy));
            todoScrollAnim.restart();
        }

        Column {
            id: cardInnerCol
            width: parent.width
            spacing: 0

            // Top row: checkbox + title + date + delete
            Item {
                id: topRow
                width: parent.width
                height: Math.max(32, titleInput.implicitHeight + 14)

                Row {
                    anchors.fill: parent
                    anchors.leftMargin: 10
                    anchors.rightMargin: 10
                    spacing: 8

                    // Checkbox
                    Rectangle {
                        anchors.verticalCenter: parent.verticalCenter
                        width: 18
                        height: 18
                        radius: 6
                        color: todoCard.isDone ? Theme.accentActive : "transparent"
                        border.width: 2
                        border.color: todoCard.isDone ? Theme.accentActive : Theme.rgba(Theme.textMuted, 0.35)
                        scale: todoCard.isDone ? 1.06 : 1.0
                        Behavior on color { ColorAnimation { duration: 200 } }
                        Behavior on scale { NumberAnimation { duration: 200; easing.type: Easing.OutBack } }

                        TintedIcon {
                            anchors.centerIn: parent
                            iconName: "object-select-symbolic"
                            size: 14
                            tintColor: "#ffffff"
                            opacity: todoCard.isDone ? 1 : 0
                            scale: todoCard.isDone ? 1.0 : 0.45
                            Behavior on opacity { NumberAnimation { duration: 180 } }
                            Behavior on scale { NumberAnimation { duration: 200; easing.type: Easing.OutBack } }
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: ObsidianService.toggleTodo(todoCard.todoItem)
                        }
                    }

                    // Inline title input
                    Rectangle {
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width - 18 - dateBadge.width - delBtn.width - 24
                        height: todoCard.isEditing ? Math.max(26, titleInput.implicitHeight + 8) : Math.max(20, titleInput.implicitHeight + 2)
                        clip: true
                        radius: 8
                        color: todoCard.isEditing ? Qt.rgba(0, 0, 0, 0.22) : "transparent"
                        border.width: 2
                        border.color: todoCard.isEditing ? Qt.rgba(1, 1, 1, 0.1) : "transparent"
                        Behavior on height { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                        Behavior on color { ColorAnimation { duration: 160 } }
                        Behavior on border.color { ColorAnimation { duration: 160 } }

                        TextInput {
                            id: titleInput
                            enabled: todoCard.isEditing
                            anchors.verticalCenter: parent.verticalCenter
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.leftMargin: todoCard.isEditing ? 8 : 0
                            anchors.rightMargin: todoCard.isEditing ? 8 : 0
                            Behavior on anchors.leftMargin { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                            Behavior on anchors.rightMargin { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                            text: todoCard.todoItem ? (todoCard.todoItem.text || "") : ""
                            readOnly: !todoCard.isEditing
                            font.family: Theme.fontUi
                            font.pixelSize: 13
                            font.weight: Font.Medium
                            font.strikeout: todoCard.isDone
                            color: Theme.textMain
                            selectionColor: Theme.rgba(Theme.accentActive, 0.28)
                            selectedTextColor: "#ffffff"
                            cursorVisible: todoCard.isEditing && activeFocus
                            onAccepted: {
                                if (todoCard.isEditing) todoCard.saveEdit();
                            }
                            Keys.onEscapePressed: todoCard.cancelEdit()
                            Keys.onPressed: (ev) => root.textEditDownKey(titleInput, ev)
                        }
                    }

                    // Date badge
                    Rectangle {
                        id: dateBadge
                        anchors.verticalCenter: parent.verticalCenter
                        width: dateTxt.implicitWidth + 12
                        height: dateTxt.implicitHeight + 4
                        radius: 6
                        color: Qt.rgba(1, 1, 1, 0.045)

                        Text {
                            id: dateTxt
                            anchors.centerIn: parent
                            text: todoCard.todoItem ? (todoCard.todoItem.sourceLabel || "") : ""
                            font.family: Theme.fontMono
                            font.pixelSize: 11 // 10.5px CSS
                            color: Theme.rgba(Theme.textMuted, 0.52)
                        }
                    }

                    // Delete button
                    Rectangle {
                        id: delBtn
                        anchors.verticalCenter: parent.verticalCenter
                        width: 22
                        height: 22
                        radius: 6
                        color: delMouse.containsMouse ? Theme.rgba(Theme.accentActive, 0.14) : "transparent"
                        opacity: delMouse.containsMouse ? 1.0 : (cardHover.hovered ? 0.78 : 0.18)
                        Behavior on opacity { NumberAnimation { duration: 160 } }

                        TintedIcon {
                            anchors.centerIn: parent
                            iconName: "window-close-symbolic"
                            size: 14
                            tintColor: delMouse.containsMouse ? Theme.accentActive : Theme.rgba(Theme.textMuted, 0.6)
                        }

                        MouseArea {
                            id: delMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: ObsidianService.deleteTodo(todoCard.todoItem)
                        }
                    }
                }
            }

            // Description reveal
            Item {
                width: parent.width
                clip: true
                readonly property bool showDesc: todoCard.isEditing || todoCard.hasBody
                // Target the final height directly (same expression as descWrap, +7),
                // instead of descWrap.height + 7: chasing an animated target leaves
                // the clip lagging behind and shows empty space after collapse.
                height: showDesc ? ((todoCard.isEditing ? Math.max(44, bodyEdit.contentHeight + 12) : Math.max(20, bodyEdit.contentHeight)) + 7) : 0
                visible: height > 0.5
                Behavior on height { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }

                Rectangle {
                    id: descWrap
                    x: 10
                    width: parent.width - 20
                    height: todoCard.isEditing ? Math.max(44, bodyEdit.contentHeight + 12) : Math.max(20, bodyEdit.contentHeight)
                    radius: 9
                    color: todoCard.isEditing ? Qt.rgba(0, 0, 0, 0.2) : "transparent"
                    border.width: 2
                    border.color: todoCard.isEditing ? Theme.borderControl : "transparent"
                    Behavior on height { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
                    Behavior on color { ColorAnimation { duration: 160 } }
                    Behavior on border.color { ColorAnimation { duration: 160 } }

                    Text {
                        visible: todoCard.isEditing && bodyEdit.text.length === 0
                        x: 8
                        y: 6
                        text: "Description..."
                        font.family: Theme.fontUi
                        font.pixelSize: 13 // 12.5px CSS
                        color: Theme.rgba(Theme.textMuted, 0.4)
                    }

                    TextEdit {
                        id: bodyEdit
                        enabled: todoCard.isEditing
                        anchors.fill: parent
                        anchors.leftMargin: todoCard.isEditing ? 8 : 0
                        anchors.rightMargin: todoCard.isEditing ? 8 : 0
                        anchors.topMargin: todoCard.isEditing ? 6 : 0
                        anchors.bottomMargin: todoCard.isEditing ? 6 : 0
                        Behavior on anchors.leftMargin { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                        Behavior on anchors.rightMargin { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                        Behavior on anchors.topMargin { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                        Behavior on anchors.bottomMargin { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                        text: todoCard.todoItem ? (todoCard.todoItem.body || "") : ""
                        readOnly: !todoCard.isEditing
                        wrapMode: TextEdit.Wrap
                        font.family: Theme.fontUi
                        font.pixelSize: 13 // 12.5px CSS
                        color: todoCard.isEditing ? Theme.rgba(Theme.textMain, 0.92) : Theme.rgba(Theme.textMuted, 0.55)
                        selectionColor: Theme.rgba(Theme.accentActive, 0.28)
                        selectedTextColor: "#ffffff"
                        cursorVisible: todoCard.isEditing && activeFocus

                        Keys.onPressed: (ev) => {
                            if (ev.key === Qt.Key_Escape) {
                                todoCard.cancelEdit();
                                ev.accepted = true;
                            } else if ((ev.key === Qt.Key_Return || ev.key === Qt.Key_Enter) && (ev.modifiers & Qt.ControlModifier)) {
                                todoCard.saveEdit();
                                ev.accepted = true;
                            } else if (ev.key === Qt.Key_Down) {
                                root.textEditDownKey(bodyEdit, ev);
                            }
                        }
                    }
                }
            }

            // Edit actions reveal (Cancel / Save)
            Item {
                id: btnsReveal
                width: parent.width
                clip: true
                height: todoCard.isEditing ? (editBtnsRow.height + 12) : 0
                visible: height > 0.5
                Behavior on height { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }

                Row {
                    id: editBtnsRow
                    anchors.right: parent.right
                    anchors.rightMargin: 10
                    y: 2
                    spacing: 8

                    Rectangle {
                        width: cancelTxt.implicitWidth + 24
                        height: cancelTxt.implicitHeight + 10
                        radius: 9
                        color: cancelMouse.containsMouse ? Theme.surfaceControlHover : Theme.surfaceControl

                        Text {
                            id: cancelTxt
                            anchors.centerIn: parent
                            text: "Cancel"
                            font.family: Theme.fontUi
                            font.pixelSize: 12
                            font.weight: Font.Medium
                            color: cancelMouse.containsMouse ? Theme.textMain : Theme.rgba(Theme.textMuted, 0.78)
                        }

                        MouseArea {
                            id: cancelMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: todoCard.cancelEdit()
                        }
                    }

                    Rectangle {
                        width: saveTxt.implicitWidth + 24
                        height: saveTxt.implicitHeight + 10
                        radius: 9
                        color: saveMouse.containsMouse ? Theme.rgba(Theme.accentActive, 0.36) : Theme.rgba(Theme.accentActive, 0.24)
                        border.width: 2
                        border.color: saveMouse.containsMouse ? Theme.rgba(Theme.accentActive, 0.72) : Theme.rgba(Theme.accentActive, 0.52)

                        Text {
                            id: saveTxt
                            anchors.centerIn: parent
                            text: "Save"
                            font.family: Theme.fontUi
                            font.pixelSize: 12
                            font.weight: Font.Medium
                            color: "#ffffff"
                        }

                        MouseArea {
                            id: saveMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: todoCard.saveEdit()
                        }
                    }
                }
            }
        }
    }

    Rectangle {
        id: obsidianCard
        anchors.fill: parent
        radius: Theme.radiusPopup
        color: Theme.surfacePopup
        border.width: 2
        border.color: Theme.borderSubtle

        opacity: 1
        scale: root.cardOpenAnim ? 1.0 : 0.98
        transform: Translate {
            y: root.cardOpenAnim ? 0 : -6
            Behavior on y { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
        }
        Behavior on scale { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }

        Column {
            x: 18 // 2px border + 16px padding
            y: 18
            width: parent.width - 36
            height: parent.height - 36
            spacing: 12

            // Header
            Item {
                width: parent.width
                height: 22

                Row {
                    anchors.left: parent.left
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 8

                    TintedIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        iconName: "view-list-symbolic"
                        size: 16
                        tintColor: Theme.accentActive
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: "Tasks"
                        font.family: Theme.fontUi
                        font.pixelSize: 15
                        font.weight: Font.DemiBold
                        color: Theme.textMain
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: "·  diary"
                        font.family: Theme.fontUi
                        font.pixelSize: 13 // 12.5px CSS
                        font.weight: Font.Medium
                        color: Theme.rgba(Theme.textMuted, 0.45)
                    }
                }

                Text {
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    text: root.activeCount + " active"
                    font.family: Theme.fontMono
                    font.pixelSize: 11
                    color: Theme.rgba(Theme.textMuted, 0.52)
                }
            }

            // Quick-capture input
            Rectangle {
                id: captureBox
                width: parent.width
                height: captureEdit.lineCount <= 1 ? 46 : Math.max(46, Math.min(110, Math.ceil(captureEdit.contentHeight) + 22))
                radius: Theme.radiusControl
                color: Qt.rgba(1, 1, 1, 0.055)
                border.width: 2
                border.color: captureEdit.activeFocus ? Theme.rgba(Theme.accentActive, 0.45) : Theme.borderControl

                Behavior on height { NumberAnimation { duration: 130; easing.type: Easing.OutCubic } }
                Behavior on border.color { ColorAnimation { duration: 160; easing.type: Easing.OutCubic } }

                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.IBeamCursor
                    onClicked: {
                        root.editingId = "";
                        captureEdit.forceActiveFocus();
                    }
                }

                Row {
                    anchors.fill: parent
                    anchors.leftMargin: 14
                    anchors.rightMargin: 14
                    anchors.topMargin: 11
                    anchors.bottomMargin: 11
                    spacing: 10

                    Item {
                        width: 16
                        height: 24

                        TintedIcon {
                            anchors.centerIn: parent
                            iconName: "list-add-symbolic"
                            size: 16
                            tintColor: Theme.accentActive
                        }
                    }

                    Item {
                        width: parent.width - 26
                        height: parent.height
                        clip: true

                        Text {
                            height: 24
                            anchors.top: parent.top
                            verticalAlignment: Text.AlignVCenter
                            visible: captureEdit.text.length === 0
                            text: "New task…"
                            font.family: Theme.fontUi
                            font.pixelSize: 14
                            font.weight: Font.Medium
                            color: Theme.rgba(Theme.textMain, 0.45)
                        }

                        TextEdit {
                            id: captureEdit
                            anchors.fill: parent
                            wrapMode: TextEdit.Wrap
                            verticalAlignment: captureEdit.lineCount <= 1 ? TextEdit.AlignVCenter : TextEdit.AlignTop
                            font.family: Theme.fontUi
                            font.pixelSize: 14
                            font.weight: Font.Medium
                            color: Theme.textMain
                            selectionColor: Theme.rgba(Theme.accentActive, 0.28)
                            selectedTextColor: "#ffffff"
                            cursorVisible: activeFocus
                            cursorDelegate: Rectangle {
                                width: 2
                                radius: 2
                                color: Theme.accentActive
                                visible: captureEdit.activeFocus
                                opacity: root._caretSolid ? 1.0 : caretPulseVal
                                property real caretPulseVal: 1.0
                                SequentialAnimation on caretPulseVal {
                                    running: root.isOpen && captureEdit.activeFocus && !root._caretSolid
                                    loops: Animation.Infinite
                                    NumberAnimation { from: 1.0; to: 1.0; duration: 540 }
                                    NumberAnimation { from: 0.0; to: 0.0; duration: 540 }
                                }
                            }

                            onTextChanged: root.pauseCaretBlink()
                            onCursorPositionChanged: root.pauseCaretBlink()

                            Keys.onPressed: (ev) => {
                                if (ev.key === Qt.Key_Escape) {
                                    if (root.editingId !== "") {
                                        root.editingId = "";
                                    } else {
                                        ModalService.closeModal("obsidian");
                                    }
                                    ev.accepted = true;
                                } else if ((ev.key === Qt.Key_Return || ev.key === Qt.Key_Enter) && !(ev.modifiers & Qt.ShiftModifier)) {
                                    root.submitCapture();
                                    ev.accepted = true;
                                } else if (ev.key === Qt.Key_Down) {
                                    root.textEditDownKey(captureEdit, ev);
                                }
                            }
                        }
                    }
                }
            }

            // Empty State
            Item {
                visible: !ObsidianService.todos || ObsidianService.todos.length === 0
                width: parent.width
                height: Math.max(120, parent.height - 22 - captureBox.height - 24)

                Text {
                    anchors.centerIn: parent
                    text: "No tasks — add one above"
                    font.family: Theme.fontUi
                    font.pixelSize: 13 // 12.5px CSS
                    color: Theme.rgba(Theme.textMuted, 0.45)
                }
            }

            // Scrollable Tasks List
            Item {
                id: todoScrollWrap
                visible: ObsidianService.todos && ObsidianService.todos.length > 0
                width: parent.width
                height: Math.max(120, parent.height - 22 - captureBox.height - 24)
                clip: true

                Flickable {
                    id: todoScroll
                    anchors.fill: parent
                    contentWidth: width
                    contentHeight: todoCol.implicitHeight
                    boundsBehavior: Flickable.StopAtBounds
                    clip: true

                    WheelHandler {
                        onWheel: (ev) => {
                            const dy = ev.angleDelta.y;
                            if (dy === 0) return;
                            const step = (dy / 120) * 130;
                            const maxY = Math.max(0, todoScroll.contentHeight - todoScroll.height);
                            todoScrollAnim.to = Math.max(0, Math.min(maxY, todoScroll.contentY - step));
                            todoScrollAnim.restart();
                        }
                    }

                    NumberAnimation {
                        id: todoScrollAnim
                        target: todoScroll
                        property: "contentY"
                        duration: 200
                        easing.type: Easing.OutCubic
                    }

                    Column {
                        id: todoCol
                        width: todoScroll.width
                        spacing: 6

                        // Active Section
                        Column {
                            visible: root.activeTodos.length > 0
                            width: parent.width
                            spacing: 6

                            Text {
                                leftPadding: 2
                                text: "Active"
                                font.family: Theme.fontUi
                                font.pixelSize: 12 // 11.5px CSS
                                font.weight: Font.DemiBold
                                color: Theme.rgba(Theme.textMuted, 0.55)
                            }

                            Repeater {
                                model: root.activeTodos
                                delegate: TodoCard {
                                    required property var modelData
                                    todoItem: modelData
                                }
                            }
                        }

                        // Done Section
                        Column {
                            visible: root.doneTodos.length > 0
                            width: parent.width
                            topPadding: root.activeTodos.length > 0 ? 10 : 0
                            spacing: 6

                            Rectangle {
                                visible: root.activeTodos.length > 0
                                width: parent.width
                                height: 1
                                color: Theme.borderSubtle
                            }

                            Text {
                                leftPadding: 2
                                topPadding: root.activeTodos.length > 0 ? 4 : 0
                                text: "Done"
                                font.family: Theme.fontUi
                                font.pixelSize: 12 // 11.5px CSS
                                font.weight: Font.DemiBold
                                color: Theme.rgba(Theme.textMuted, 0.55)
                            }

                            Repeater {
                                model: root.doneTodos
                                delegate: TodoCard {
                                    required property var modelData
                                    todoItem: modelData
                                }
                            }
                        }
                    }
                }
            }
        }

        // Minimal 4px vertical scrollbar indicator in right gutter
        Rectangle {
            id: todoScrollBar
            visible: todoScrollWrap.visible && todoScroll.contentHeight > todoScroll.height
            anchors.right: parent.right
            anchors.rightMargin: 8
            width: 4
            radius: 2
            color: todoSbHover.hovered ? Theme.rgba(Theme.accentActive, 0.65) : Qt.rgba(1, 1, 1, 0.12)
            Behavior on color { ColorAnimation { duration: 150 } }
            readonly property real ratio: todoScroll.contentHeight > 0 ? Math.min(1, todoScroll.height / todoScroll.contentHeight) : 1
            height: Math.max(24, Math.round(todoScrollWrap.height * ratio))
            y: {
                const maxY = Math.max(1, todoScroll.contentHeight - todoScroll.height);
                const frac = Math.max(0, Math.min(1, todoScroll.contentY / maxY));
                return 18 + todoScrollWrap.y + Math.round(frac * (todoScrollWrap.height - height));
            }
            HoverHandler { id: todoSbHover }
        }
    }
}
