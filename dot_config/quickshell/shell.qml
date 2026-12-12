//@ pragma Env QT_QPA_PLATFORMTHEME=gtk3
import Quickshell
import Quickshell.Io
import QtQuick
import "./services"
import "./widget/common"
import "./widget/wallpaper"
import "./widget/bar"
import "./widget/spotify"
import "./widget/launcher"
import "./widget/clipboard"
import "./widget/controlcenter"
import "./widget/obsidian"
import "./widget/notifications"

ShellRoot {
    id: root

    Variants {
        model: Quickshell.screens
        Scope {
            id: screenScope
            required property var modelData

            WallpaperBackground {
                modelData: screenScope.modelData
            }

            Bar {
                modelData: screenScope.modelData
            }

            SpotifyPopup {
                modelData: screenScope.modelData
            }

            Backdrop {
                screen: screenScope.modelData
                active: ModalService.backdropActive
                    && ModalService.modalVisibleOnMonitor
                    && (ModalService.modalMonitor === "" || screenScope.modelData.name === ModalService.modalMonitor)
                onClicked: ModalService.closeAllModals()
            }
        }
    }

    Launcher {}

    ClipboardPreview {
        id: clipPreview
    }

    Clipboard {
        previewWindow: clipPreview
    }

    ControlCenter {}

    ObsidianHub {}

    NotificationPopups {}

    IpcHandler {
        target: "shell"
        function launcher(): void { ModalService.toggleModal("launcher"); }
        function clipboard(): void { ModalService.toggleModal("clipboard"); }
        function spotify(): void { ModalService.toggleModal("spotify"); }
        function brightness(): void { ModalService.toggleModal("brightness"); }
        function controlcenter(): void { ModalService.toggleModal("controlcenter"); }
        function obsidian(): void { ModalService.toggleModal("obsidian"); }
        function setWallpaper(path: string): void { WallpaperService.applyWallpaper(path); }
    }
}
