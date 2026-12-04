pragma Singleton
import QtQuick

QtObject {
    id: root

    // Active modal: "" | "launcher" | "clipboard" | "controlcenter" | "obsidian"
    property string activeModal: ""
    property bool backdropActive: false
    property string spotifyExpandedMonitor: ""
    property string modalMonitor: ""
    property int modalWorkspace: -1

    readonly property bool isKeyboardModal: activeModal === "launcher"
        || activeModal === "clipboard"
        || activeModal === "obsidian"

    readonly property bool modalVisibleOnMonitor: activeModal !== ""
        && (modalMonitor === "" || modalWorkspace <= 0
            || HyprlandService.isWorkspaceVisibleOnMonitor(modalMonitor, modalWorkspace))

    readonly property bool modalFocusedContext: isKeyboardModal
        && modalVisibleOnMonitor
        && modalMonitor !== ""
        && HyprlandService.focusedMonitorName === modalMonitor
        && HyprlandService.activeWorkspaceId === modalWorkspace

    onModalFocusedContextChanged: {
        HyprlandService.setSubmap(modalFocusedContext ? "modal" : "reset");
    }

    Component.onCompleted: {
        HyprlandService.setSubmap("reset");
    }

    function collapseSpotify() {
        if (spotifyExpandedMonitor !== "") {
            spotifyExpandedMonitor = "";
        }
    }

    function expandSpotify(connector) {
        activeModal = "";
        backdropActive = false;
        modalMonitor = "";
        modalWorkspace = -1;
        const target = (connector && connector.length > 0)
            ? connector
            : HyprlandService.focusedMonitorName;
        if (!target) return;
        spotifyExpandedMonitor = target;
    }

    function toggleSpotify(connector) {
        if (spotifyExpandedMonitor !== "" && (!connector || spotifyExpandedMonitor === connector)) {
            collapseSpotify();
        } else {
            expandSpotify(connector);
        }
    }

    function closeModal(target) {
        if (target === "spotify") {
            collapseSpotify();
            return;
        }
        if (activeModal === target) {
            activeModal = "";
            backdropActive = false;
            modalMonitor = "";
            modalWorkspace = -1;
        }
    }

    function closeAllModals() {
        collapseSpotify();
        activeModal = "";
        backdropActive = false;
        modalMonitor = "";
        modalWorkspace = -1;
    }

    function toggleModal(target) {
        if (target === "spotify") {
            toggleSpotify("");
            return;
        }
        collapseSpotify();
        if (activeModal === target) {
            activeModal = "";
            backdropActive = false;
            modalMonitor = "";
            modalWorkspace = -1;
        } else {
            modalMonitor = HyprlandService.focusedMonitorName;
            modalWorkspace = HyprlandService.activeWorkspaceId;
            backdropActive = true;
            activeModal = target;
        }
    }
}
