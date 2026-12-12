pragma Singleton
import QtQuick

QtObject {
    id: root

    // Active modal: "" | "launcher" | "clipboard" | "controlcenter" | "obsidian"
    property string activeModal: ""
    property bool backdropActive: false
    property string spotifyExpandedMonitor: ""
    property string brightnessExpandedMonitor: ""
    property var brightnessRightMargins: ({})
    property var brightnessBarWidths: ({})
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
        collapseBrightness();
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

    function setBrightnessAnchor(connector, rightMargin) {
        if (!connector || rightMargin <= 0) return;
        if (brightnessRightMargins[connector] === rightMargin) return;
        const copy = Object.assign({}, brightnessRightMargins);
        copy[connector] = rightMargin;
        brightnessRightMargins = copy;
    }

    function setBrightnessBarWidth(connector, w) {
        if (!connector || w <= 0) return;
        if (brightnessBarWidths[connector] === w) return;
        const copy = Object.assign({}, brightnessBarWidths);
        copy[connector] = w;
        brightnessBarWidths = copy;
    }

    function getBrightnessRightMargin(connector) {
        return (connector && brightnessRightMargins[connector]) ? brightnessRightMargins[connector] : 173;
    }

    function getBrightnessBarWidth(connector) {
        return (connector && brightnessBarWidths[connector]) ? brightnessBarWidths[connector] : 66;
    }

    function collapseBrightness() {
        if (brightnessExpandedMonitor !== "") {
            brightnessExpandedMonitor = "";
        }
    }

    function expandBrightness(connector) {
        collapseSpotify();
        activeModal = "";
        backdropActive = false;
        modalMonitor = "";
        modalWorkspace = -1;
        const target = (connector && connector.length > 0)
            ? connector
            : HyprlandService.focusedMonitorName;
        if (!target) return;
        brightnessExpandedMonitor = target;
    }

    function toggleBrightness(connector) {
        if (brightnessExpandedMonitor !== "" && (!connector || brightnessExpandedMonitor === connector)) {
            collapseBrightness();
        } else {
            expandBrightness(connector);
        }
    }

    function closeModal(target) {
        if (target === "spotify") {
            collapseSpotify();
            return;
        }
        if (target === "brightness") {
            collapseBrightness();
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
        collapseBrightness();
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
        if (target === "brightness") {
            toggleBrightness("");
            return;
        }
        collapseSpotify();
        collapseBrightness();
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
