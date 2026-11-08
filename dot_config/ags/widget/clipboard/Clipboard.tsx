import { execAsync } from "ags/process";
import { createState } from "gnim";
import BaseLauncher from "../launcher/BaseLauncher";

interface ClipItem {
	id: string;
	raw: string;
	text: string;
}

export default function Clipboard() {
	const [items, setItems] = createState<ClipItem[]>([]);

	async function loadClipboard() {
		try {
			const out = await execAsync([
				"bash",
				"-c",
				"cliphist list | (iconv -f UTF-8 -t UTF-8 -c 2>/dev/null || true)",
			]);
			const lines = out.split("\n").filter((l) => l.trim().length > 0);
			const parsed: ClipItem[] = lines.map((line) => {
				const tabIdx = line.indexOf("\t");
				if (tabIdx === -1) {
					return { id: line, raw: line, text: line };
				}
				return {
					id: line.slice(0, tabIdx).trim(),
					raw: line,
					text: line.slice(tabIdx + 1).trim(),
				};
			});
			setItems(parsed);
		} catch (err) {
			console.error("Failed to load clipboard:", err);
			setItems([]);
		}
	}

	loadClipboard();

	function handleCopy(item: ClipItem) {
		execAsync(["bash", "-c", 'cliphist decode "$1" | wl-copy', "--", item.id])
			.catch((err) => console.error("Failed to copy clipboard item:", err));
	}

	return (
		<BaseLauncher<ClipItem>
			name="clipboard"
			className="Clipboard"
			placeholder="Search clipboard..."
			searchIcon="edit-paste-symbolic"
			emptyIcon="edit-paste-symbolic"
			emptyTitle="Clipboard is empty"
			items={items}
			getId={(item) => item.id}
			getItemLabel={(item) => item.text}
			filterItems={(query, all) => {
				const q = query.toLowerCase().trim();
				if (!q) return all.slice(0, 50);
				return all.filter((i) => i.text.toLowerCase().includes(q)).slice(0, 50);
			}}
			onOpen={loadClipboard}
			onLaunch={handleCopy}
		/>
	);
}
