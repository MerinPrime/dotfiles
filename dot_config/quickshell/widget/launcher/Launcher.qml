pragma ComponentBehavior: Bound
import QtQuick
import Quickshell.Io
import "../.."
import "../../services"
import "../common"

BaseLauncher {
    id: root

    modalName: "launcher"
    placeholder: "Search..."
    searchIcon: "system-search-symbolic"
    emptyIcon: "edit-find-symbolic"
    emptyTitle: "No applications found"
    emptySubtitle: "Try changing your search query"

    Process { id: copyProc }

    function fuzzyScore(text, q) {
        if (q.length < 2 || q.length > text.length) return 0;
        let qi = 0, firstIdx = -1, lastIdx = -1, consecutive = 0, score = 0;
        for (let ti = 0; ti < text.length && qi < q.length; ti++) {
            if (text[ti] === q[qi]) {
                if (firstIdx === -1) firstIdx = ti;
                lastIdx = ti;
                consecutive++;
                score += 10 + consecutive * 6;
                if (ti === 0 || /[\s\-_.]/.test(text[ti - 1])) score += 12;
                qi++;
            } else {
                consecutive = 0;
            }
        }
        if (qi !== q.length) return 0;
        const span = Math.max(1, lastIdx - firstIdx + 1);
        const compactness = (q.length / span) * 25;
        const gapPenalty = (span - q.length) * 1.5;
        return Math.max(50, Math.min(95, Math.round(score + compactness - gapPenalty)));
    }

    function damerauLevenshtein(a, b) {
        const m = a.length, n = b.length;
        const dp = [];
        for (let i = 0; i <= m; i++) {
            const row = new Array(n + 1).fill(0);
            row[0] = i;
            dp.push(row);
        }
        for (let j = 0; j <= n; j++) dp[0][j] = j;
        for (let i = 1; i <= m; i++) {
            for (let j = 1; j <= n; j++) {
                const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                    val = Math.min(val, dp[i - 2][j - 2] + cost);
                }
                dp[i][j] = val;
            }
        }
        return dp[m][n];
    }

    function typoScore(name, q) {
        if (q.length < 3) return 0;
        const maxDist = q.length <= 4 ? 1 : (q.length <= 8 ? 2 : 3);
        const candidates = [name].concat(name.split(/[\s\-_]+/).filter(Boolean));
        let best = 0;
        for (let c = 0; c < candidates.length; c++) {
            const word = candidates[c];
            const targets = word.length > q.length ? [word, word.slice(0, q.length)] : [word];
            for (let t = 0; t < targets.length; t++) {
                const target = targets[t];
                if (Math.abs(target.length - q.length) > maxDist) continue;
                const dist = damerauLevenshtein(q, target);
                if (dist <= maxDist) {
                    const base = 45 - dist * 12;
                    const firstBonus = word[0] === q[0] ? 6 : 0;
                    const lenBonus = target === word ? 2 : 0;
                    best = Math.max(best, base + firstBonus + lenBonus);
                }
            }
        }
        return best;
    }

    function getAppScore(app, q) {
        const name = app.name.toLowerCase();
        const desc = (app.description || "").toLowerCase();
        if (name === q) return 1000;
        if (name.indexOf(q) === 0) return 800;
        const words = name.split(/[\s\-_]+/);
        for (let i = 0; i < words.length; i++) {
            if (words[i].indexOf(q) === 0) return 600;
        }
        if (name.indexOf(q) !== -1) return 400;
        if (desc.indexOf(q) === 0) return 200;
        if (desc.indexOf(q) !== -1) return 100;
        const subseq = fuzzyScore(name, q);
        if (subseq > 0) return subseq;
        return typoScore(name, q);
    }

    itemsModel: {
        const rawQ = (root.query || "").trim();
        const q = rawQ.toLowerCase();
        const math = CalcService.evaluateMath(rawQ);
        const list = [];

        if (math !== null) {
            const resVal = math.rawResult;
            list.push({
                id: "calculator-result-" + rawQ,
                name: math.formattedExpression + " = " + math.formattedResult,
                description: "Copy Result",
                icon: "",
                customLaunch: () => {
                    copyProc.exec(["bash", "-c", "printf '%s' \"$1\" | wl-copy", "--", resVal]);
                }
            });
        }

        const allApps = AppsService.apps || [];
        if (!q) {
            return list.concat(allApps.slice(0, 30));
        }

        const scored = [];
        for (let i = 0; i < allApps.length; i++) {
            const s = getAppScore(allApps[i], q);
            if (s > 0) scored.push({ app: allApps[i], score: s });
        }

        scored.sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            const bUsage = AppsService.getUsage(b.app.id);
            const aUsage = AppsService.getUsage(a.app.id);
            if (bUsage !== aUsage) return bUsage - aUsage;
            if (a.app.name.length !== b.app.name.length) return a.app.name.length - b.app.name.length;
            return a.app.name.localeCompare(b.app.name);
        });

        for (let i = 0; i < scored.length && list.length < 30; i++) {
            list.push(scored[i].app);
        }
        return list;
    }

    onOpened: {
        if (!AppsService.apps || AppsService.apps.length === 0) {
            AppsService.refresh();
        }
    }
    onLaunched: (item) => {
        if (!item) return;
        AppsService.recordLaunch(item.id);
        AppsService.launchEntry(item);
    }

    rowDelegate: Component {
        Rectangle {
            id: rowBox
            property var itemData: null
            property int itemIndex: 0
            property var launcherRef: null

            readonly property bool isSelected: launcherRef && launcherRef.selectedIndex === itemIndex
            readonly property bool hasIcon: itemData && itemData.icon && itemData.icon.length > 0
            readonly property bool hasDesc: itemData && itemData.description && itemData.description.length > 0

            width: parent ? parent.width : 492
            height: 64
            radius: Theme.radiusControl
            color: isSelected ? Theme.rgba(Theme.accentActive, 0.12) : "transparent"
            border.width: 2
            border.color: isSelected ? Theme.rgba(Theme.accentActive, 0.28) : "transparent"

            Behavior on color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }
            Behavior on border.color { ColorAnimation { duration: 180; easing.type: Easing.OutCubic } }

            Row {
                anchors.fill: parent
                anchors.leftMargin: 14
                anchors.rightMargin: 14
                spacing: rowBox.hasIcon ? 16 : 0

                TintedIcon {
                    visible: rowBox.hasIcon
                    anchors.verticalCenter: parent.verticalCenter
                    iconName: rowBox.itemData ? (rowBox.itemData.icon || "") : ""
                    size: 44
                    tinted: false
                }

                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - (rowBox.hasIcon ? 60 : 0)
                    spacing: 2

                    Text {
                        width: parent.width
                        text: rowBox.itemData ? (rowBox.itemData.name || "") : ""
                        font.family: Theme.fontUi
                        font.pixelSize: 14 // 13.5px CSS
                        font.weight: rowBox.isSelected ? Font.DemiBold : Font.Medium
                        color: rowBox.isSelected ? "#ffffff" : Theme.rgba(Theme.textMain, 0.8)
                        elide: Text.ElideRight
                        maximumLineCount: 1
                    }

                    Text {
                        width: parent.width
                        visible: rowBox.hasDesc
                        text: rowBox.itemData ? (rowBox.itemData.description || "") : ""
                        font.family: Theme.fontUi
                        font.pixelSize: 12
                        font.weight: Font.Normal
                        color: rowBox.isSelected ? Theme.rgba(Theme.textMain, 0.75) : Theme.rgba(Theme.textMuted, 0.55)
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
                    if (rowBox.launcherRef) rowBox.launcherRef.handlePointerSelect(rowBox.itemIndex);
                }
                onEntered: {
                    if (rowBox.launcherRef) rowBox.launcherRef.handlePointerSelect(rowBox.itemIndex);
                }
                onClicked: {
                    if (rowBox.launcherRef && rowBox.itemData) rowBox.launcherRef.triggerLaunch(rowBox.itemData);
                }
            }
        }
    }
}
