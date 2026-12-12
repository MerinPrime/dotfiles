pragma Singleton
import QtQuick
import Quickshell.Services.Notifications

QtObject {
    id: root

    property var popupList: []
    property real expireProgress: 1.0
    property bool isSwapping: false
    property bool pillHovered: false
    property bool cardHovered: false
    property int anchorRightMargin: 24
    property string anchorConnector: ""

    property bool _rawPillHovered: false
    property bool _rawCardHovered: false
    readonly property int leaveCollapseDelayMs: 450
    property double _pendingActivationUntil: 0

    function consumePendingActivation() {
        if (Date.now() <= _pendingActivationUntil) {
            _pendingActivationUntil = 0;
            return true;
        }
        return false;
    }

    readonly property bool isPillExpanded: popupList.length > 0 && (pillHovered || cardHovered)
    readonly property bool topHasPanel: popupList.length > 0 && popupList[0].value !== null
    readonly property bool isDropdownOpen: topHasPanel && (pillHovered || cardHovered)

    property NotificationServer _server: NotificationServer {
        keepOnReload: true
        bodySupported: true
        actionsSupported: true
        imageSupported: true
        extraHints: ["value", "x-canonical-private-synchronous"]

        onNotification: (notif) => {
            if (!notif) return;
            notif.tracked = true;
            const nid = notif.id;
            notif.closed.connect(() => {
                root._dismissPopup(nid);
            });
            root._handleIncoming(notif);
        }
    }

    function _handleIncoming(notif) {
        const id = notif.id;
        const hints = notif.hints || ({});

        let val = null;
        if (typeof hints["value"] === "number") {
            val = Math.max(0, Math.min(100, hints["value"]));
        } else if (hints["value"] !== undefined && hints["value"] !== null && !isNaN(Number(hints["value"]))) {
            val = Math.max(0, Math.min(100, Number(hints["value"])));
        }

        let syncTag = null;
        if (typeof hints["x-canonical-private-synchronous"] === "string" && hints["x-canonical-private-synchronous"].length > 0) {
            syncTag = hints["x-canonical-private-synchronous"];
        }

        const acts = [];
        const rawActs = notif.actions || [];
        for (let i = 0; i < rawActs.length; i++) {
            const a = rawActs[i];
            if (a && (String(a.identifier) === "default" || String(a.text || "").trim().length > 0)) {
                acts.push({ id: String(a.identifier), label: String(a.text), _act: a });
            }
        }

        // Quickshell Notification.expireTimeout is in seconds (double), or ms if > 120
        let timeoutMs = 5000;
        if (notif.expireTimeout > 0) {
            timeoutMs = notif.expireTimeout <= 120 ? Math.round(notif.expireTimeout * 1000) : Math.round(notif.expireTimeout);
        } else if (syncTag === "volume") {
            timeoutMs = 1500;
        }

        const entry = {
            id: id,
            appName: notif.appName || "",
            appIcon: notif.appIcon || "",
            summary: notif.summary || "",
            body: notif.body || "",
            image: notif.image || "",
            actions: acts,
            value: val,
            syncTag: syncTag,
            timeoutMs: timeoutMs,
            remainingMs: timeoutMs,
            _notif: notif
        };

        const cur = popupList.slice();
        let existingIdx = -1;
        for (let i = 0; i < cur.length; i++) {
            if ((syncTag && cur[i].syncTag === syncTag) || cur[i].id === id) {
                existingIdx = i;
                break;
            }
        }

        if (existingIdx >= 0) {
            const oldNotif = cur[existingIdx]._notif;
            cur[existingIdx] = entry;
            popupList = cur;
            if (oldNotif && oldNotif !== notif) {
                try { oldNotif.tracked = false; } catch (e) {}
            }
        } else {
            const combined = [entry].concat(cur);
            for (let i = 5; i < combined.length; i++) {
                try { if (combined[i]._notif) combined[i]._notif.tracked = false; } catch (e) {}
            }
            popupList = combined.slice(0, 5);
        }
        if (popupList.length > 0 && popupList[0].id === id) {
            expireProgress = 1.0;
        }
    }

    property FrameAnimation _expireAnim: FrameAnimation {
        running: root.popupList.length > 0 && !root._rawPillHovered && !root._rawCardHovered && !root.pillHovered && !root.cardHovered
        onTriggered: {
            if (root.popupList.length === 0) return;
            const dtMs = Math.min(100, Math.max(1, frameTime * 1000));
            const top = root.popupList[0];
            top.remainingMs = Math.max(0, top.remainingMs - dtMs);
            root.expireProgress = top.timeoutMs > 0 ? Math.max(0, Math.min(1, top.remainingMs / top.timeoutMs)) : 0;
            if (top.remainingMs <= 0) {
                const expiredNotif = top._notif;
                root._dismissPopup(top.id);
                try { if (expiredNotif) expiredNotif.expire(); } catch (e) {}
            }
        }
    }

    function setAnchor(rightMargin, connector) {
        anchorRightMargin = rightMargin;
        anchorConnector = connector || "";
    }

    property Timer _leaveTimer: Timer {
        interval: root.leaveCollapseDelayMs
        repeat: false
        onTriggered: {
            if (!root._rawPillHovered && !root._rawCardHovered) {
                root.pillHovered = false;
                root.cardHovered = false;
            }
        }
    }

    function resetHover() {
        _leaveTimer.stop();
        _rawPillHovered = false;
        _rawCardHovered = false;
        pillHovered = false;
        cardHovered = false;
    }

    function setPillHovered(val) {
        _rawPillHovered = val;
        _leaveTimer.stop();
        if (val) {
            if (!pillHovered && popupList.length > 0) pillHovered = true;
        } else {
            _leaveTimer.restart();
        }
    }

    function setCardHovered(val) {
        _rawCardHovered = val;
        _leaveTimer.stop();
        if (val) {
            if (!cardHovered) cardHovered = true;
        } else {
            _leaveTimer.restart();
        }
    }

    property var _pendingTransitionQueue: []
    property Timer _swapTimer: Timer {
        interval: 140
        repeat: false
        onTriggered: {
            const q = root._pendingTransitionQueue;
            root._pendingTransitionQueue = [];
            for (let i = 0; i < q.length; i++) {
                try { q[i](); } catch (e) {}
            }
            root.isSwapping = false;
        }
    }

    function runTransition(fn, willClearAll) {
        _swapTimer.stop();
        const remainingAfter = willClearAll ? 0 : Math.max(0, popupList.length - 1);
        if (remainingAfter === 0 && _pendingTransitionQueue.length === 0) {
            resetHover();
            fn();
            return;
        }
        isSwapping = true;
        _pendingTransitionQueue.push(fn);
        _swapTimer.restart();
    }

    function _dismissPopup(id) {
        let found = false;
        const next = [];
        for (let i = 0; i < popupList.length; i++) {
            if (popupList[i].id !== id) next.push(popupList[i]);
            else found = true;
        }
        if (!found) return;
        popupList = next;
        if (next.length === 0) {
            expireProgress = 0;
            resetHover();
        } else {
            const head = next[0];
            expireProgress = head.timeoutMs > 0 ? Math.max(0, Math.min(1, head.remainingMs / head.timeoutMs)) : 0;
        }
    }

    function dismissAll() {
        runTransition(() => {
            const cur = root.popupList;
            for (let i = 0; i < cur.length; i++) {
                try { if (cur[i]._notif) cur[i]._notif.dismiss(); } catch (e) {}
            }
            root.popupList = [];
            root.expireProgress = 0;
            root.resetHover();
        }, true);
    }

    function dismissNotification(id) {
        runTransition(() => {
            let target = null;
            for (let i = 0; i < root.popupList.length; i++) {
                if (root.popupList[i].id === id) { target = root.popupList[i]; break; }
            }
            root._dismissPopup(id);
            try { if (target && target._notif) target._notif.dismiss(); } catch (e) {}
        }, false);
    }

    function activateNotification(id) {
        _pendingActivationUntil = Date.now() + 800;
        runTransition(() => {
            let target = null;
            for (let i = 0; i < root.popupList.length; i++) {
                if (root.popupList[i].id === id) { target = root.popupList[i]; break; }
            }
            if (target && target.actions && target.actions.length > 0) {
                let defAct = null;
                for (let j = 0; j < target.actions.length; j++) {
                    if (target.actions[j].id === "default") { defAct = target.actions[j]; break; }
                }
                const chosen = defAct || target.actions[0];
                try { if (chosen && chosen._act) chosen._act.invoke(); } catch (e) {}
            }
            root._dismissPopup(id);
        }, false);
    }

    function invokeAction(id, actionId) {
        _pendingActivationUntil = Date.now() + 800;
        runTransition(() => {
            let target = null;
            for (let i = 0; i < root.popupList.length; i++) {
                if (root.popupList[i].id === id) { target = root.popupList[i]; break; }
            }
            if (target && target.actions) {
                for (let j = 0; j < target.actions.length; j++) {
                    if (target.actions[j].id === actionId) {
                        try { if (target.actions[j]._act) target.actions[j]._act.invoke(); } catch (e) {}
                        break;
                    }
                }
            }
            root._dismissPopup(id);
        }, false);
    }
}
