pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import "../.."
import "../../services"
import "../common"

PanelWindow {
    id: root

    readonly property bool isOpen: ModalService.activeModal === "controlcenter"
    property bool showBtList: false
    property bool showAudioList: false
    property bool sliderHovered: false
    property bool cardOpenAnim: false

    property string dayOfWeek: Qt.formatDateTime(new Date(), "dddd")
    property string dateRest: Qt.formatDateTime(new Date(), "dd MMMM")

    Timer {
        interval: 60000
        repeat: true
        running: true
        onTriggered: {
            const d = new Date();
            root.dayOfWeek = Qt.formatDateTime(d, "dddd");
            root.dateRest = Qt.formatDateTime(d, "dd MMMM");
        }
    }

    Timer {
        id: openTimer
        interval: 16
        repeat: false
        onTriggered: {
            if (root.isOpen) root.cardOpenAnim = true;
        }
    }

    onIsOpenChanged: {
        if (isOpen) {
            const d = new Date();
            dayOfWeek = Qt.formatDateTime(d, "dddd");
            dateRest = Qt.formatDateTime(d, "dd MMMM");
            cardOpenAnim = false;
            openTimer.restart();
        } else {
            openTimer.stop();
            cardOpenAnim = false;
            showBtList = false;
            showAudioList = false;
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
    margins.top: 54
    margins.right: 24
    implicitWidth: 316
    implicitHeight: Math.min(Math.max(460, HyprlandService.focusedMonitorHeight - 80), Math.max(460, card.height + 16))

    anchors {
        top: true
        right: true
    }

    WlrLayershell.namespace: "qs-controlcenter"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

    readonly property string volumeIcon: {
        if (ControlCenterService.muted || ControlCenterService.volume <= 0.004) return "audio-volume-muted-symbolic";
        if (ControlCenterService.volume < 0.34) return "audio-volume-low-symbolic";
        if (ControlCenterService.volume < 0.67) return "audio-volume-medium-symbolic";
        return "audio-volume-high-symbolic";
    }

    MouseArea {
        anchors.fill: parent
        onClicked: ModalService.closeModal("controlcenter")
    }

    Rectangle {
        id: card
        anchors.top: parent.top
        anchors.left: parent.left
        width: 316
        height: mainCol.implicitHeight + 28 + 4 // 14px*2 padding + 2px*2 border
        radius: 22
        color: Theme.surfacePopup
        border.width: 2
        border.color: Theme.borderSubtle

        opacity: root.cardOpenAnim ? 1 : 0
        scale: root.cardOpenAnim ? 1.0 : 0.97
        transform: Translate {
            y: root.cardOpenAnim ? 0 : -8
            Behavior on y { NumberAnimation { duration: 240; easing.type: Easing.OutCubic } }
        }
        Behavior on opacity { NumberAnimation { duration: 200; easing.type: Easing.OutCubic } }
        Behavior on scale { NumberAnimation { duration: 240; easing.type: Easing.OutCubic } }

        Column {
            id: mainCol
            x: 17 // 2px border + 15px padding
            y: 16 // 2px border + 14px padding
            width: 316 - 34
            spacing: 10

            // Header
            Row {
                width: parent.width
                leftPadding: 2
                rightPadding: 2
                bottomPadding: 2
                spacing: 6

                Text {
                    text: root.dayOfWeek
                    font.family: Theme.fontUi
                    font.pixelSize: 14 // 13.5px CSS
                    font.weight: Font.DemiBold
                    color: Theme.textMain
                }

                Text {
                    text: root.dateRest
                    font.family: Theme.fontUi
                    font.pixelSize: 13
                    font.weight: Font.Medium
                    color: Theme.rgba(Theme.textMuted, 0.48)
                }
            }

            // Quick Toggles Row
            Row {
                width: parent.width
                spacing: 8

                readonly property real pillW: (width - spacing) / 2

                // VPN Pill
                Rectangle {
                    id: vpnPill
                    readonly property bool isActive: VpnService.status === "connected"
                    width: parent.pillW
                    height: 48
                    radius: 14
                    color: isActive
                        ? (vpnMouse.containsMouse ? Qt.rgba(46 / 255, 16 / 255, 22 / 255, 0.52) : Qt.rgba(36 / 255, 13 / 255, 18 / 255, 0.42))
                        : (vpnMouse.containsMouse ? Qt.rgba(1, 1, 1, 0.065) : Qt.rgba(1, 1, 1, 0.035))
                    border.width: 1
                    border.color: isActive
                        ? (vpnMouse.containsMouse ? Theme.rgba(Theme.accentActive, 0.3) : Theme.rgba(Theme.accentActive, 0.22))
                        : (vpnMouse.containsMouse ? Qt.rgba(1, 1, 1, 0.09) : Qt.rgba(1, 1, 1, 0.045))

                    Behavior on color { ColorAnimation { duration: 220; easing.type: Easing.OutCubic } }
                    Behavior on border.color { ColorAnimation { duration: 220; easing.type: Easing.OutCubic } }

                    Row {
                        anchors.fill: parent
                        anchors.leftMargin: 12
                        anchors.rightMargin: 12
                        spacing: 9

                        TintedIcon {
                            anchors.verticalCenter: parent.verticalCenter
                            iconName: "network-vpn-symbolic"
                            size: 16
                            tintColor: vpnPill.isActive ? Theme.accentActive : Theme.rgba(Theme.textMuted, 0.65)
                        }

                        Column {
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 25
                            spacing: 0

                            Text {
                                width: parent.width
                                text: "VPN"
                                font.family: Theme.fontUi
                                font.pixelSize: 13 // 12.5px CSS
                                font.weight: Font.DemiBold
                                color: vpnPill.isActive ? "#ffffff" : Theme.rgba(Theme.textMain, 0.92)
                                elide: Text.ElideRight
                            }

                            Text {
                                width: parent.width
                                text: {
                                    const st = VpnService.status;
                                    if (st === "connected") return "Connected";
                                    if (st === "connecting") return "Switching...";
                                    if (st === "error") return "Error";
                                    return "Off";
                                }
                                font.family: Theme.fontUi
                                font.pixelSize: 11
                                font.weight: Font.Medium
                                color: vpnPill.isActive ? Theme.rgba(Theme.spotifyColor, 0.85) : Theme.rgba(Theme.textMuted, 0.48)
                                elide: Text.ElideRight
                                maximumLineCount: 1
                            }
                        }
                    }

                    MouseArea {
                        id: vpnMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: VpnService.toggleVpn()
                    }
                }

                // Bluetooth Split Pill
                Rectangle {
                    id: btPill
                    readonly property bool isActive: ControlCenterService.btPowered
                    width: parent.pillW
                    height: 48
                    radius: 14
                    clip: true
                    color: isActive
                        ? Qt.rgba(36 / 255, 13 / 255, 18 / 255, 0.42)
                        : Qt.rgba(1, 1, 1, 0.035)
                    border.width: 1
                    border.color: isActive
                        ? Theme.rgba(Theme.accentActive, 0.22)
                        : Qt.rgba(1, 1, 1, 0.045)

                    Behavior on color { ColorAnimation { duration: 220; easing.type: Easing.OutCubic } }
                    Behavior on border.color { ColorAnimation { duration: 220; easing.type: Easing.OutCubic } }

                    Row {
                        anchors.fill: parent
                        spacing: 0

                        // Main toggle area
                        Rectangle {
                            width: parent.width - 26
                            height: parent.height
                            color: btMainMouse.containsMouse ? Qt.rgba(1, 1, 1, 0.035) : "transparent"

                            Row {
                                anchors.fill: parent
                                anchors.leftMargin: 12
                                anchors.rightMargin: 4
                                spacing: 9

                                TintedIcon {
                                    anchors.verticalCenter: parent.verticalCenter
                                    iconName: "bluetooth-symbolic"
                                    size: 16
                                    tintColor: btPill.isActive ? Theme.accentActive : Theme.rgba(Theme.textMuted, 0.65)
                                }

                                Column {
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: parent.width - 25
                                    spacing: 0

                                    Text {
                                        width: parent.width
                                        text: "Bluetooth"
                                        font.family: Theme.fontUi
                                        font.pixelSize: 13
                                        font.weight: Font.DemiBold
                                        color: btPill.isActive ? "#ffffff" : Theme.rgba(Theme.textMain, 0.92)
                                        elide: Text.ElideRight
                                    }

                                    Text {
                                        width: parent.width
                                        text: !btPill.isActive ? "Off" : (ControlCenterService.btConnectedName || "On")
                                        font.family: Theme.fontUi
                                        font.pixelSize: 11
                                        font.weight: Font.Medium
                                        color: btPill.isActive ? Theme.rgba(Theme.spotifyColor, 0.85) : Theme.rgba(Theme.textMuted, 0.48)
                                        elide: Text.ElideRight
                                        maximumLineCount: 1
                                    }
                                }
                            }

                            MouseArea {
                                id: btMainMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: ControlCenterService.toggleBluetooth()
                            }
                        }

                        // Chevron area
                        Rectangle {
                            width: 26
                            height: parent.height
                            color: btChevMouse.containsMouse
                                ? Qt.rgba(1, 1, 1, 0.08)
                                : (root.showBtList ? Qt.rgba(1, 1, 1, 0.05) : "transparent")

                            TintedIcon {
                                anchors.centerIn: parent
                                iconName: root.showBtList ? "pan-up-symbolic" : "pan-down-symbolic"
                                size: 12
                                tintColor: btChevMouse.containsMouse
                                    ? "#ffffff"
                                    : (root.showBtList ? Theme.accentActive : Theme.rgba(Theme.textMuted, 0.48))
                            }

                            MouseArea {
                                id: btChevMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    root.showBtList = !root.showBtList;
                                    if (root.showBtList) root.showAudioList = false;
                                }
                            }
                        }
                    }
                }
            }

            // Bluetooth Devices Accordion
            Item {
                width: parent.width
                clip: true
                readonly property bool revealed: ControlCenterService.btPowered && root.showBtList
                height: revealed ? btDrawer.height : 0
                visible: height > 0.5
                Behavior on height { NumberAnimation { duration: 200; easing.type: Easing.OutCubic } }

                Rectangle {
                    id: btDrawer
                    width: parent.width
                    height: btCol.implicitHeight + 8
                    radius: 12
                    color: Qt.rgba(1, 1, 1, 0.025)

                    Column {
                        id: btCol
                        x: 4
                        y: 4
                        width: parent.width - 8
                        spacing: 2

                        Item {
                            visible: ControlCenterService.btDevices.length === 0
                            width: parent.width
                            height: 28

                            Text {
                                anchors.centerIn: parent
                                text: "No paired devices"
                                font.family: Theme.fontUi
                                font.pixelSize: 12
                                color: Theme.rgba(Theme.textMuted, 0.45)
                            }
                        }

                        Repeater {
                            model: ControlCenterService.btDevices
                            delegate: Rectangle {
                                id: btDevRow
                                required property var modelData
                                width: btCol.width
                                height: 30
                                radius: 9
                                color: modelData.connected
                                    ? (btDevMouse.containsMouse ? Qt.rgba(46 / 255, 16 / 255, 22 / 255, 0.52) : Qt.rgba(36 / 255, 13 / 255, 18 / 255, 0.42))
                                    : (btDevMouse.containsMouse ? Qt.rgba(1, 1, 1, 0.055) : "transparent")
                                Behavior on color { ColorAnimation { duration: 150 } }

                                Row {
                                    anchors.fill: parent
                                    anchors.leftMargin: 10
                                    anchors.rightMargin: 10
                                    spacing: 9

                                    TintedIcon {
                                        anchors.verticalCenter: parent.verticalCenter
                                        iconName: btDevRow.modelData.icon || "bluetooth-symbolic"
                                        size: 14
                                        tintColor: btDevRow.modelData.connected ? Theme.accentActive : Theme.rgba(Theme.textMuted, 0.6)
                                    }

                                    Text {
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: parent.width - 14 - 6 - 18 - (batLbl.visible ? (batLbl.implicitWidth + 9) : 0)
                                        text: btDevRow.modelData.name || ""
                                        font.family: Theme.fontUi
                                        font.pixelSize: 12
                                        font.weight: btDevRow.modelData.connected ? Font.DemiBold : Font.Medium
                                        color: btDevRow.modelData.connected ? "#ffffff" : Theme.rgba(Theme.textMain, 0.85)
                                        elide: Text.ElideRight
                                        maximumLineCount: 1
                                    }

                                    Text {
                                        id: batLbl
                                        visible: btDevRow.modelData.battery >= 0
                                        anchors.verticalCenter: parent.verticalCenter
                                        text: btDevRow.modelData.battery + "%"
                                        font.family: Theme.fontMono
                                        font.pixelSize: 11
                                        font.weight: Font.Medium
                                        color: Theme.rgba(Theme.textMuted, 0.55)
                                    }

                                    Rectangle {
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: 6
                                        height: 6
                                        radius: 3
                                        color: btDevRow.modelData.connected ? Theme.accentActive : Qt.rgba(1, 1, 1, 0.14)
                                    }
                                }

                                MouseArea {
                                    id: btDevMouse
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: ControlCenterService.toggleDeviceConnection(btDevRow.modelData.device)
                                }
                            }
                        }
                    }
                }
            }

            // Separator
            Rectangle {
                width: parent.width - 4
                anchors.horizontalCenter: parent.horizontalCenter
                height: 1
                color: Qt.rgba(1, 1, 1, 0.055)
            }

            // Volume Section
            Column {
                width: parent.width
                leftPadding: 2
                rightPadding: 2
                spacing: 6

                Item {
                    width: parent.width - 4
                    height: 24

                    Row {
                        anchors.fill: parent
                        spacing: 6

                        Rectangle {
                            id: muteBtn
                            anchors.verticalCenter: parent.verticalCenter
                            width: 24
                            height: 24
                            radius: 8
                            color: muteMouse.containsMouse ? Qt.rgba(1, 1, 1, 0.08) : "transparent"

                            TintedIcon {
                                anchors.centerIn: parent
                                iconName: root.volumeIcon
                                size: 15
                                tintColor: muteMouse.containsMouse
                                    ? "#ffffff"
                                    : (ControlCenterService.muted ? Theme.rgba(Theme.textMuted, 0.45) : Theme.rgba(Theme.textMain, 0.85))
                            }

                            MouseArea {
                                id: muteMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: ControlCenterService.toggleMute()
                            }
                        }

                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 24 - pctLbl.implicitWidth - (audChev.visible ? 28 : 0) - 12
                            text: ControlCenterService.speakerName
                            font.family: Theme.fontUi
                            font.pixelSize: 13 // 12.5px CSS
                            font.weight: Font.Medium
                            color: Theme.rgba(Theme.textMain, 0.88)
                            elide: Text.ElideRight
                            maximumLineCount: 1
                        }

                        Text {
                            id: pctLbl
                            anchors.verticalCenter: parent.verticalCenter
                            text: ControlCenterService.muted ? "Muted" : (Math.round(ControlCenterService.volume * 100) + "%")
                            font.family: Theme.fontMono
                            font.pixelSize: 12 // 11.5px CSS
                            font.weight: Font.DemiBold
                            color: ControlCenterService.muted ? Theme.rgba(Theme.textMuted, 0.45) : Theme.rgba(Theme.spotifyColor, 0.9)
                        }

                        Rectangle {
                            id: audChev
                            visible: ControlCenterService.speakers.length > 1
                            anchors.verticalCenter: parent.verticalCenter
                            width: 22
                            height: 22
                            radius: 7
                            color: (audChevMouse.containsMouse || root.showAudioList) ? Qt.rgba(1, 1, 1, 0.08) : "transparent"

                            TintedIcon {
                                anchors.centerIn: parent
                                iconName: root.showAudioList ? "pan-up-symbolic" : "pan-down-symbolic"
                                size: 12
                                tintColor: (audChevMouse.containsMouse || root.showAudioList) ? "#ffffff" : Theme.rgba(Theme.textMuted, 0.5)
                            }

                            MouseArea {
                                id: audChevMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    root.showAudioList = !root.showAudioList;
                                    if (root.showAudioList) root.showBtList = false;
                                }
                            }
                        }
                    }
                }

                // Volume Slider
                Item {
                    id: volSlider
                    width: parent.width - 4
                    height: 16

                    readonly property real padX: 5
                    readonly property real trackW: Math.max(1, width - padX * 2)
                    readonly property real barH: root.sliderHovered ? 5 : 4
                    readonly property real knobR: root.sliderHovered ? 5.5 : 4.5
                    readonly property real val: ControlCenterService.volume

                    Rectangle {
                        x: volSlider.padX
                        y: (volSlider.height - volSlider.barH) / 2
                        width: volSlider.trackW
                        height: volSlider.barH
                        radius: volSlider.barH / 2
                        color: Qt.rgba(1, 1, 1, 0.09)
                        Behavior on height { NumberAnimation { duration: 120 } }
                    }

                    Rectangle {
                        visible: volSlider.val > 0.004
                        x: volSlider.padX
                        y: (volSlider.height - volSlider.barH) / 2
                        width: Math.max(volSlider.barH, volSlider.trackW * volSlider.val)
                        height: volSlider.barH
                        radius: volSlider.barH / 2
                        color: ControlCenterService.muted ? Qt.rgba(1, 1, 1, 0.22) : Qt.rgba(196 / 255, 67 / 255, 86 / 255, 0.9)
                    }

                    Rectangle {
                        x: volSlider.padX + volSlider.trackW * volSlider.val - volSlider.knobR
                        y: volSlider.height / 2 - volSlider.knobR
                        width: volSlider.knobR * 2
                        height: volSlider.knobR * 2
                        radius: volSlider.knobR
                        color: Qt.rgba(1, 1, 1, ControlCenterService.muted ? 0.55 : (root.sliderHovered ? 1.0 : 0.9))
                    }

                    MouseArea {
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onEntered: root.sliderHovered = true
                        onExited: root.sliderHovered = false
                        onPressed: (ev) => {
                            const norm = Math.max(0, Math.min(1, (ev.x - volSlider.padX) / volSlider.trackW));
                            ControlCenterService.setAudioVolume(norm);
                        }
                        onPositionChanged: (ev) => {
                            if (pressed) {
                                const norm = Math.max(0, Math.min(1, (ev.x - volSlider.padX) / volSlider.trackW));
                                ControlCenterService.setAudioVolume(norm);
                            }
                        }
                    }

                    WheelHandler {
                        onWheel: (ev) => {
                            const step = ev.angleDelta.y > 0 ? 0.05 : -0.05;
                            ControlCenterService.setAudioVolume(ControlCenterService.volume + step);
                        }
                    }
                }

                // Audio Output Accordion
                Item {
                    width: parent.width - 4
                    clip: true
                    readonly property bool revealed: root.showAudioList && ControlCenterService.speakers.length > 1
                    height: revealed ? (audDrawer.height + 4) : 0
                    visible: height > 0.5
                    Behavior on height { NumberAnimation { duration: 200; easing.type: Easing.OutCubic } }

                    Rectangle {
                        id: audDrawer
                        y: 4
                        width: parent.width
                        height: audCol.implicitHeight + 8
                        radius: 12
                        color: Qt.rgba(1, 1, 1, 0.025)

                        Column {
                            id: audCol
                            x: 4
                            y: 4
                            width: parent.width - 8
                            spacing: 2

                            Repeater {
                                model: ControlCenterService.speakers
                                delegate: Rectangle {
                                    id: audRow
                                    required property var modelData
                                    width: audCol.width
                                    height: 30
                                    radius: 9
                                    color: modelData.isDefault
                                        ? (audRowMouse.containsMouse ? Qt.rgba(46 / 255, 16 / 255, 22 / 255, 0.52) : Qt.rgba(36 / 255, 13 / 255, 18 / 255, 0.42))
                                        : (audRowMouse.containsMouse ? Qt.rgba(1, 1, 1, 0.055) : "transparent")
                                    Behavior on color { ColorAnimation { duration: 150 } }

                                    Row {
                                        anchors.fill: parent
                                        anchors.leftMargin: 10
                                        anchors.rightMargin: 10
                                        spacing: 9

                                        TintedIcon {
                                            anchors.verticalCenter: parent.verticalCenter
                                            iconName: audRow.modelData.icon || "audio-speakers-symbolic"
                                            size: 14
                                            tintColor: audRow.modelData.isDefault ? Theme.accentActive : Theme.rgba(Theme.textMuted, 0.6)
                                        }

                                        Text {
                                            anchors.verticalCenter: parent.verticalCenter
                                            width: parent.width - 14 - 6 - 18
                                            text: audRow.modelData.name || ""
                                            font.family: Theme.fontUi
                                            font.pixelSize: 12
                                            font.weight: audRow.modelData.isDefault ? Font.DemiBold : Font.Medium
                                            color: audRow.modelData.isDefault ? "#ffffff" : Theme.rgba(Theme.textMain, 0.85)
                                            elide: Text.ElideRight
                                            maximumLineCount: 1
                                        }

                                        Rectangle {
                                            anchors.verticalCenter: parent.verticalCenter
                                            width: 6
                                            height: 6
                                            radius: 3
                                            color: audRow.modelData.isDefault ? Theme.accentActive : Qt.rgba(1, 1, 1, 0.14)
                                        }
                                    }

                                    MouseArea {
                                        id: audRowMouse
                                        anchors.fill: parent
                                        hoverEnabled: true
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: ControlCenterService.setDefaultSpeaker(audRow.modelData.node)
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
