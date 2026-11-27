import GLib from "gi://GLib?version=2.0";
import { execAsync } from "ags/process";
import { createState } from "gnim";
import BaseLauncher from "../launcher/BaseLauncher";
import { applyWallpaper } from "./WallpaperBackground";

interface WallpaperItem {
	name: string;
	path: string;
}

export default function Wallpaper() {
	const [items, setItems] = createState<WallpaperItem[]>([]);

	async function loadWallpapers() {
		try {
			const home = GLib.get_home_dir();
			const wallDir = `${home}/.local/share/wallpapers`;
			const out = await execAsync(`ls -1 "${wallDir}"`);
			const files = out.split("\n").filter((f) => {
				const lower = f.toLowerCase().trim();
				return (
					lower.endsWith(".png") ||
					lower.endsWith(".jpg") ||
					lower.endsWith(".jpeg") ||
					lower.endsWith(".webp") ||
					lower.endsWith(".heic") ||
					lower.endsWith(".mp4") ||
					lower.endsWith(".webm") ||
					lower.endsWith(".mkv") ||
					lower.endsWith(".mov")
				);
			});
			setItems(
				files.map((f) => ({
					name: f.trim(),
					path: `${wallDir}/${f.trim()}`,
				})),
			);
		} catch {
			setItems([]);
		}
	}

	loadWallpapers();

	function handleSelect(item: WallpaperItem) {
		applyWallpaper(item.path);
	}

	return (
		<BaseLauncher<WallpaperItem>
			name="wallpaper"
			className="Wallpaper"
			placeholder="Search wallpaper..."
			searchIcon="preferences-desktop-wallpaper-symbolic"
			emptyIcon="preferences-desktop-wallpaper-symbolic"
			emptyTitle="No wallpapers found"
			items={items}
			getId={(item) => item.path}
			getItemLabel={(item) => item.name}
			filterItems={(query, all) => {
				const q = query.toLowerCase().trim();
				if (!q) return all;
				return all.filter((i) => i.name.toLowerCase().includes(q));
			}}
			onOpen={loadWallpapers}
			onLaunch={handleSelect}
		/>
	);
}
