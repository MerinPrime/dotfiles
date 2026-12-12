pragma ComponentBehavior: Bound
import QtQuick
import "../.."
import "../../services"

Rectangle {
    id: root

    property bool islandHovered: false

    implicitWidth: Math.round(wsRow.implicitWidth) + 12 // 2px*2 border + 4px*2 padding
    implicitHeight: 38
    height: 38
    width: implicitWidth
    radius: Theme.radiusBar
    color: islandHovered ? Theme.surfaceBarHover : Theme.surfaceBar
    border.width: 2
    border.color: islandHovered ? Theme.borderActive : Theme.borderSubtle

    Behavior on color { ColorAnimation { duration: 250; easing.type: Easing.OutCubic } }
    Behavior on border.color { ColorAnimation { duration: 250; easing.type: Easing.OutCubic } }

    HoverHandler {
        onHoveredChanged: root.islandHovered = hovered
    }

    Item {
        id: innerArea
        anchors.fill: parent
        anchors.margins: 2
        anchors.leftMargin: 6
        anchors.rightMargin: 6

        // Cubic Bezier evaluator matching AGS Workspaces.tsx
        function cubicBezier(p1x, p1y, p2x, p2y, t) {
            let u = t;
            for (let i = 0; i < 8; i++) {
                const curX = 3 * (1 - u) * (1 - u) * u * p1x + 3 * (1 - u) * u * u * p2x + u * u * u;
                const dx = 3 * (1 - u) * (1 - u) * p1x + 6 * (1 - u) * u * (p2x - p1x) + 3 * u * u * (1 - p2x);
                if (Math.abs(dx) < 1e-6) break;
                u = Math.max(0, Math.min(1, u - (curX - t) / dx));
            }
            return 3 * (1 - u) * (1 - u) * u * p1y + 3 * (1 - u) * u * u * p2y + u * u * u;
        }

        function easeLeading(t) { return cubicBezier(0.18, 0.9, 0.25, 1.0, t); }
        function easeTrailing(t) { return cubicBezier(0.35, 0.0, 0.15, 1.04, t); }
        function easeWs(t) { return cubicBezier(0.4, 0.0, 0.2, 1.0, t); }

        readonly property int wsAnimDuration: 240
        readonly property int durationLead: 240
        readonly property int delayTrail: 20
        readonly property int durationTrail: 250

        property real curLeft: 0
        property real curRight: 0
        property real curY: 5
        property real curH: 24
        property real startLeft: 0
        property real startRight: 0
        property real targetLeft: 0
        property real targetRight: 0
        property real targetY: 5
        property real targetH: 24
        property bool animating: false
        property bool pinSettledDuringSwitch: false
        property int lastAnimatedWsId: -1
        property double startMs: 0
        property double trackUntilMs: 0
        property bool layoutTracking: false
        property bool pillInitialized: false

        function requestLayoutTrack(durationMs) {
            const until = Date.now() + durationMs;
            if (until > trackUntilMs) trackUntilMs = until;
            layoutTracking = true;
        }

        ListModel {
            id: wsModel
        }

        function syncWorkspaceModel(initialLoad) {
            const target = HyprlandService.workspaces || [];
            const targetSet = {};
            for (let i = 0; i < target.length; i++) {
                targetSet[target[i]] = true;
            }

            let changed = false;

            // Update existing entries: re-show exiting ones or mark absent ones for exit
            for (let i = 0; i < wsModel.count; i++) {
                const entry = wsModel.get(i);
                if (targetSet[entry.wsId]) {
                    if (!entry.targetShown) {
                        wsModel.setProperty(i, "targetShown", true);
                        changed = true;
                    }
                } else if (entry.targetShown) {
                    wsModel.setProperty(i, "targetShown", false);
                    changed = true;
                }
            }

            // Insert new workspaces in ascending ID order
            for (let i = 0; i < target.length; i++) {
                const id = target[i];
                let found = false;
                for (let j = 0; j < wsModel.count; j++) {
                    if (wsModel.get(j).wsId === id) {
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    let insertIdx = wsModel.count;
                    for (let j = 0; j < wsModel.count; j++) {
                        if (wsModel.get(j).wsId > id) {
                            insertIdx = j;
                            break;
                        }
                    }
                    wsModel.insert(insertIdx, {
                        wsId: id,
                        targetShown: true,
                        isInitial: Boolean(initialLoad)
                    });
                    changed = true;
                }
            }

            if (changed && !initialLoad) {
                requestLayoutTrack(wsAnimDuration + 100);
            }
        }

        function removeSlotById(id) {
            for (let i = 0; i < wsModel.count; i++) {
                if (wsModel.get(i).wsId === id) {
                    const entry = wsModel.get(i);
                    if (!entry.targetShown) {
                        wsModel.remove(i, 1);
                        requestLayoutTrack(80);
                    }
                    break;
                }
            }
        }

        Component.onCompleted: {
            syncWorkspaceModel(true);
            Qt.callLater(() => syncTargetBounds(true));
        }

        function findActiveEntry() {
            const activeId = HyprlandService.activeWorkspaceId;
            for (let i = 0; i < wsRepeater.count; i++) {
                const it = wsRepeater.itemAt(i);
                if (it && it.wsId === activeId) return { item: it, index: i };
            }
            return null;
        }

        function hasExitingBefore(index) {
            for (let k = 0; k < index && k < wsModel.count; k++) {
                if (!wsModel.get(k).targetShown) return true;
            }
            return false;
        }

        function computeActiveBounds(info, ignoreExitingBefore) {
            if (!info || !info.item) return null;
            const btn = info.item;
            const pos = btn.mapToItem(innerArea, 0, 0);
            let rowX = pos.x;
            if (ignoreExitingBefore) {
                rowX = 0;
                for (let k = 0; k < info.index; k++) {
                    const entry = k < wsModel.count ? wsModel.get(k) : null;
                    if (entry && !entry.targetShown) continue;
                    const prev = wsRepeater.itemAt(k);
                    if (prev) rowX += prev.width;
                }
            } else if (info.index > 0 && btn.x <= 0.1) {
                // Row polish hasn't positioned the newly inserted slot yet; compute exact position from preceding slots
                rowX = 0;
                for (let k = 0; k < info.index; k++) {
                    const prev = wsRepeater.itemAt(k);
                    if (prev) rowX += prev.width;
                }
            }
            const tLeft = rowX + 2;
            const tRight = rowX + 26;
            const h = btn.height > 0 ? btn.height : 24;
            const y = btn.height > 0 ? pos.y : Math.round((innerArea.height - h) / 2);
            return { left: tLeft, right: tRight, y: y, h: h };
        }

        function syncTargetBounds(immediate) {
            const info = findActiveEntry();
            const curWsId = HyprlandService.activeWorkspaceId;
            const isSwitch = !pillInitialized || immediate || curWsId !== lastAnimatedWsId;
            const ignoreExiting = isSwitch || animating || pinSettledDuringSwitch;
            const b = computeActiveBounds(info, ignoreExiting);
            if (!b) return;

            if (!pillInitialized || immediate) {
                curLeft = b.left;
                curRight = b.right;
                curY = b.y;
                curH = b.h;
                targetLeft = b.left;
                targetRight = b.right;
                targetY = b.y;
                targetH = b.h;
                lastAnimatedWsId = curWsId;
                pinSettledDuringSwitch = false;
                pillInitialized = true;
                return;
            }

            if (curWsId !== lastAnimatedWsId) {
                pinSettledDuringSwitch = true;
            }

            if (animating && lastAnimatedWsId === curWsId) {
                if (Math.abs(b.left - curLeft) < 0.5 && Math.abs(b.right - curRight) < 0.5) {
                    curLeft = b.left;
                    curRight = b.right;
                    curY = b.y;
                    curH = b.h;
                    targetLeft = b.left;
                    targetRight = b.right;
                    targetY = b.y;
                    targetH = b.h;
                    animating = false;
                    return;
                }
                if (Math.abs(b.left - targetLeft) >= 0.5 || Math.abs(b.right - targetRight) >= 0.5) {
                    startLeft = curLeft;
                    startRight = curRight;
                    startMs = Date.now();
                }
                targetLeft = b.left;
                targetRight = b.right;
                targetY = b.y;
                targetH = b.h;
                return;
            }

            if (Math.abs(b.left - curLeft) < 0.5 && Math.abs(b.right - curRight) < 0.5 && !animating) {
                targetLeft = b.left;
                targetRight = b.right;
                targetY = b.y;
                targetH = b.h;
                lastAnimatedWsId = curWsId;
                return;
            }

            startLeft = curLeft;
            startRight = curRight;
            targetLeft = b.left;
            targetRight = b.right;
            targetY = b.y;
            targetH = b.h;
            lastAnimatedWsId = curWsId;
            startMs = Date.now();
            animating = true;
        }

        FrameAnimation {
            running: innerArea.animating || innerArea.layoutTracking
            onTriggered: {
                const now = Date.now();
                const info = innerArea.findActiveEntry();
                if (!innerArea.animating && innerArea.pinSettledDuringSwitch && (!info || !innerArea.hasExitingBefore(info.index))) {
                    innerArea.pinSettledDuringSwitch = false;
                }
                const b = innerArea.computeActiveBounds(info, innerArea.animating || innerArea.pinSettledDuringSwitch);
                if (b) {
                    innerArea.targetLeft = b.left;
                    innerArea.targetRight = b.right;
                    innerArea.targetY = b.y;
                    innerArea.targetH = b.h;
                }

                if (innerArea.animating) {
                    const elapsed = now - innerArea.startMs;
                    const tLead = Math.min(1, Math.max(0, elapsed / innerArea.durationLead));
                    const pLead = innerArea.easeLeading(tLead);
                    const tTrail = Math.min(1, Math.max(0, (elapsed - innerArea.delayTrail) / innerArea.durationTrail));
                    const pTrail = innerArea.easeTrailing(tTrail);
                    const moveR = Math.abs(innerArea.targetLeft - innerArea.startLeft) >= 0.5
                        ? innerArea.targetLeft > innerArea.startLeft
                        : innerArea.targetRight >= innerArea.startRight;

                    if (moveR) {
                        innerArea.curRight = innerArea.startRight + (innerArea.targetRight - innerArea.startRight) * pLead;
                        innerArea.curLeft = innerArea.startLeft + (innerArea.targetLeft - innerArea.startLeft) * pTrail;
                    } else {
                        innerArea.curLeft = innerArea.startLeft + (innerArea.targetLeft - innerArea.startLeft) * pLead;
                        innerArea.curRight = innerArea.startRight + (innerArea.targetRight - innerArea.startRight) * pTrail;
                    }
                    innerArea.curY = innerArea.targetY;
                    innerArea.curH = innerArea.targetH;

                    if (elapsed >= innerArea.delayTrail + innerArea.durationTrail) {
                        innerArea.curLeft = innerArea.targetLeft;
                        innerArea.curRight = innerArea.targetRight;
                        innerArea.animating = false;
                    }
                } else if (b) {
                    // Track pill smoothly while neighbor workspace slots enter/exit
                    innerArea.curLeft = b.left;
                    innerArea.curRight = b.right;
                    innerArea.curY = b.y;
                    innerArea.curH = b.h;
                }

                if (innerArea.layoutTracking && now >= innerArea.trackUntilMs) {
                    innerArea.layoutTracking = false;
                    innerArea.pinSettledDuringSwitch = false;
                }
            }
        }

        Connections {
            target: HyprlandService
            function onActiveWorkspaceIdChanged() {
                Qt.callLater(() => innerArea.syncTargetBounds(false));
            }
            function onWorkspacesChanged() {
                innerArea.syncWorkspaceModel(false);
                Qt.callLater(() => innerArea.syncTargetBounds(false));
            }
        }

        // Animated active workspace pill
        Rectangle {
            id: activePill
            readonly property real pillW: Math.max(0, innerArea.curRight - innerArea.curLeft)
            readonly property real targetW: Math.max(0, innerArea.targetRight - innerArea.targetLeft)
            readonly property real stretch: Math.max(0, pillW - targetW)
            readonly property real heightShrink: Math.min(2.5, stretch * 0.04)

            visible: innerArea.pillInitialized && pillW > 0
            x: innerArea.curLeft
            y: innerArea.curY + heightShrink / 2
            width: pillW
            height: Math.max(0, innerArea.curH - heightShrink)
            radius: 8
            color: Qt.rgba(1.0, 93 / 255, 98 / 255, 0.16)
        }

        Row {
            id: wsRow
            anchors.verticalCenter: parent.verticalCenter
            spacing: 0

            Repeater {
                id: wsRepeater
                model: wsModel

                delegate: Item {
                    id: wsSlot
                    required property int wsId
                    required property bool targetShown
                    required property bool isInitial

                    readonly property bool isActive: HyprlandService.activeWorkspaceId === wsId

                    property real slotProgress: isInitial ? 1.0 : 0.0
                    property real animStart: isInitial ? 1.0 : 0.0
                    property real animTarget: targetShown ? 1.0 : 0.0
                    property double animStartMs: Date.now()
                    property bool slotAnimating: !isInitial

                    onTargetShownChanged: {
                        const next = targetShown ? 1.0 : 0.0;
                        if (Math.abs(next - animTarget) < 0.001 && slotAnimating) return;
                        animStart = slotProgress;
                        animTarget = next;
                        animStartMs = Date.now();
                        slotAnimating = true;
                    }

                    FrameAnimation {
                        running: wsSlot.slotAnimating
                        onTriggered: {
                            const elapsed = Date.now() - wsSlot.animStartMs;
                            const t = Math.min(1, Math.max(0, elapsed / innerArea.wsAnimDuration));
                            const eased = innerArea.easeWs(t);
                            wsSlot.slotProgress = wsSlot.animStart + (wsSlot.animTarget - wsSlot.animStart) * eased;
                            if (t >= 1) {
                                wsSlot.slotProgress = wsSlot.animTarget;
                                wsSlot.slotAnimating = false;
                                if (!wsSlot.targetShown) {
                                    innerArea.removeSlotById(wsSlot.wsId);
                                }
                            }
                        }
                    }

                    clip: true
                    width: Math.max(0, Math.round(28 * slotProgress))
                    height: 24
                    anchors.verticalCenter: parent.verticalCenter

                    Component.onCompleted: {
                        if (isActive) Qt.callLater(() => innerArea.syncTargetBounds(false));
                    }

                    Rectangle {
                        id: wsBtnBg
                        x: 2
                        y: 0
                        width: 24
                        height: 24
                        radius: 8
                        opacity: wsSlot.slotProgress
                        color: {
                            if (wsMouse.containsMouse && !wsSlot.isActive) return Theme.rgba(Theme.accentActive, 0.08);
                            return "transparent";
                        }

                        Behavior on color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }

                        Text {
                            anchors.centerIn: parent
                            text: String(wsSlot.wsId)
                            font.family: Theme.fontMono
                            font.pixelSize: 12
                            font.weight: wsSlot.isActive ? Font.DemiBold : Font.Medium
                            color: {
                                if (wsSlot.isActive) return Theme.accentActive;
                                if (wsMouse.containsMouse) return Theme.rgba(Theme.accentActive, 0.68);
                                return Theme.textMain;
                            }
                            Behavior on color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }
                        }

                        MouseArea {
                            id: wsMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: HyprlandService.focusWorkspace(wsSlot.wsId)
                        }
                    }
                }
            }

            // Special messaging workspace button ("話")
            Item {
                width: 29 // 24 + margin-left 3 + margin-right 2
                height: 24
                anchors.verticalCenter: parent.verticalCenter

                Rectangle {
                    x: 3
                    y: 0
                    width: 24
                    height: 24
                    radius: 8
                    color: {
                        if (HyprlandService.isMessagingSpecialOpen) return Theme.rgba(Theme.accentActive, 0.12);
                        if (specialMouse.containsMouse) return Theme.rgba(Theme.accentActive, 0.08);
                        return "transparent";
                    }
                    Behavior on color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }

                    Text {
                        anchors.centerIn: parent
                        text: "呪"
                        font.family: Theme.fontMono
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        color: {
                            if (HyprlandService.isMessagingSpecialOpen) return Theme.accentActive;
                            if (specialMouse.containsMouse) return Theme.rgba(Theme.accentActive, 0.68);
                            return Theme.textMain;
                        }
                        Behavior on color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }
                    }

                    MouseArea {
                        id: specialMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: HyprlandService.toggleMessagingSpecial()
                    }
                }
            }
        }
    }
}
