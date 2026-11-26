import Gio from "gi://Gio?version=2.0";
import GLib from "gi://GLib?version=2.0";
import { createState } from "gnim";

export interface AppItem {
	id: string;
	name: string;
	description?: string;
	icon?: string;
	launch: () => void;
}

interface AppUsageEntry {
	count: number;
	lastUsed: number;
}

const USAGE_DIR = `${GLib.get_user_data_dir()}/ags`;
const USAGE_FILE = `${USAGE_DIR}/app-usage.json`;

function loadUsageMap(): Record<string, AppUsageEntry> {
	try {
		if (!GLib.file_test(USAGE_FILE, GLib.FileTest.EXISTS)) return {};
		const [ok, bytes] = GLib.file_get_contents(USAGE_FILE);
		if (!ok || !bytes) return {};
		const text = new TextDecoder().decode(bytes);
		const parsed = JSON.parse(text);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}

let usageMap: Record<string, AppUsageEntry> = loadUsageMap();

function saveUsageMap(): void {
	try {
		GLib.mkdir_with_parents(USAGE_DIR, 0o755);
		GLib.file_set_contents(USAGE_FILE, JSON.stringify(usageMap));
	} catch (e) {
		console.error("Failed to save app usage:", e);
	}
}

export function getAppUsage(appId: string): number {
	return usageMap[appId]?.count ?? 0;
}

export function recordAppLaunch(appId: string): void {
	if (!appId || appId.startsWith("calculator-result-")) return;
	const prev = usageMap[appId];
	usageMap[appId] = {
		count: (prev?.count ?? 0) + 1,
		lastUsed: Date.now(),
	};
	saveUsageMap();
	refreshDesktopApps();
}

const POPULAR_APPS = [
	"zen",
	"telegram",
	"vesktop",
	"spotify",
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
			const aUsage = usageMap[a.id]?.count ?? 0;
			const bUsage = usageMap[b.id]?.count ?? 0;
			if (bUsage !== aUsage) return bUsage - aUsage;

			if (aUsage > 0 && bUsage > 0) {
				const aLast = usageMap[a.id]?.lastUsed ?? 0;
				const bLast = usageMap[b.id]?.lastUsed ?? 0;
				if (bLast !== aLast) return bLast - aLast;
			}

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

const [apps, setApps] = createState<AppItem[]>(loadDesktopApps());
export const desktopApps = apps;

export function refreshDesktopApps(): void {
	setApps(loadDesktopApps());
}

const APP_DIRS = [
	"/usr/share/applications",
	"/usr/local/share/applications",
	`${GLib.get_user_data_dir()}/applications`,
	"/var/lib/flatpak/exports/share/applications",
	`${GLib.get_home_dir()}/.local/share/flatpak/exports/share/applications`,
];

const monitors: Gio.FileMonitor[] = [];
let reloadTimeoutId: any = null;

function scheduleReload(): void {
	if (reloadTimeoutId) return;
	reloadTimeoutId = setTimeout(() => {
		reloadTimeoutId = null;
		refreshDesktopApps();
	}, 300);
}

try {
	const appInfoMonitor = Gio.AppInfoMonitor.get();
	appInfoMonitor.connect("changed", scheduleReload);
} catch (e) {
	console.error("Failed to setup AppInfoMonitor:", e);
}

for (const dir of APP_DIRS) {
	try {
		const file = Gio.File.new_for_path(dir);
		if (file.query_exists(null)) {
			const monitor = file.monitor_directory(Gio.FileMonitorFlags.NONE, null);
			monitor.connect("changed", scheduleReload);
			monitors.push(monitor);
		}
	} catch (e) {
		console.error(`Failed to setup monitor for ${dir}:`, e);
	}
}
