import Gio from "gi://Gio?version=2.0";

export interface AppItem {
	id: string;
	name: string;
	description?: string;
	icon?: string;
	launch: () => void;
}

const POPULAR_APPS = [
	"zen",
	"telegram",
	"vesktop",
	"spotify",
	"amnezia",
	"steam",
	"files",
];

const IGNORED_PATTERNS = [
	"wine-extension",
	"url-handler",
	"-open.desktop",
	"bwrap",
];

export function loadDesktopApps(): AppItem[] {
	try {
		const list = Gio.AppInfo.get_all();
		const result: AppItem[] = [];
		const seenNames = new Set<string>();

		for (const item of list) {
			if (!item.should_show()) continue;
			const name = item.get_name();
			if (!name || seenNames.has(name)) continue;

			const id = (item.get_id() ?? "").toLowerCase();
			if (
				IGNORED_PATTERNS.some(
					(pattern) => id.includes(pattern) || id.endsWith(pattern),
				)
			) {
				continue;
			}

			seenNames.add(name);
			const desc = item.get_description()?.trim() || "";
			const iconObj = item.get_icon();
			const iconStr = iconObj
				? iconObj.to_string()
				: "application-x-executable";

			result.push({
				id: item.get_id() ?? name,
				name,
				description: desc,
				icon: iconStr,
				launch: () => {
					try {
						item.launch([], null);
					} catch (e) {
						console.error("Failed to launch app:", e);
					}
				},
			});
		}

		result.sort((a, b) => {
			const aLower = a.name.toLowerCase();
			const bLower = b.name.toLowerCase();

			const aPop = POPULAR_APPS.findIndex((p) => aLower.includes(p));
			const bPop = POPULAR_APPS.findIndex((p) => bLower.includes(p));

			if (aPop !== -1 && bPop !== -1) return aPop - bPop;
			if (aPop !== -1) return -1;
			if (bPop !== -1) return 1;

			return a.name.localeCompare(b.name);
		});

		return result;
	} catch (e) {
		console.error("Failed to load apps:", e);
		return [];
	}
}
