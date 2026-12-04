import QtQuick
import Qt5Compat.GraphicalEffects
import Quickshell
import Quickshell.Widgets

Item {
    id: root

    property string iconSource: ""
    property string iconName: ""
    property int size: 14
    property color tintColor: "#dfd1d4"
    property bool tinted: true

    implicitWidth: size
    implicitHeight: size
    width: size
    height: size

    readonly property bool isFile: iconSource && iconSource.length > 0
    readonly property string resolvedFileUrl: {
        if (!isFile) return "";
        return iconSource.indexOf("://") >= 0 ? iconSource : ("file://" + iconSource);
    }
    readonly property string resolvedThemeUrl: {
        if (isFile || !iconName || iconName.length === 0) return "";
        return Quickshell.iconPath(iconName, true);
    }

    // Crisp 2x rasterized Image for local SVG/file sources
    Image {
        id: fileImg
        anchors.fill: parent
        source: root.resolvedFileUrl
        sourceSize: Qt.size(root.size * 2, root.size * 2)
        fillMode: Image.PreserveAspectFit
        smooth: true
        visible: root.isFile && !root.tinted
    }

    IconImage {
        id: themeImg
        anchors.fill: parent
        implicitSize: root.size
        source: root.resolvedThemeUrl
        visible: !root.isFile && !root.tinted
    }

    ColorOverlay {
        anchors.fill: root.isFile ? fileImg : themeImg
        source: root.isFile ? fileImg : themeImg
        color: root.tintColor
        visible: root.tinted && (root.resolvedFileUrl !== "" || root.resolvedThemeUrl !== "")
    }
}
