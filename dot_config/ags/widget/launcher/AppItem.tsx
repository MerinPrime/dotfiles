import GLib from "gi://GLib?version=2.0";
import Pango from "gi://Pango?version=1.0";
import { Gdk, Gtk } from "ags/gtk4";
import { type Accessor, createMemo } from "gnim";
import type { AppItem as AppItemType } from "../../services/apps";

function getMatchedIndices(name: string, rawQuery: string): Set<number> {
	const matched = new Set<number>();
	const q = rawQuery.trim().toLowerCase();
	if (!q) return matched;

	const lower = name.toLowerCase();

	// 1. Exact substring match
	const subIdx = lower.indexOf(q);
	if (subIdx !== -1) {
		for (let i = subIdx; i < subIdx + q.length; i++) {
			matched.add(i);
		}
		return matched;
	}

	// 2. Subsequence fuzzy match (e.g. "vesop" -> "Vesktop")
	let qi = 0;
	const subseqIndices: number[] = [];
	for (let ni = 0; ni < lower.length && qi < q.length; ni++) {
		if (lower[ni] === q[qi]) {
			subseqIndices.push(ni);
			qi++;
		}
	}
	if (qi === q.length) {
		for (const idx of subseqIndices) matched.add(idx);
		return matched;
	}

	// 3. Typo-tolerant fallback: highlight matching chars in order
	let ni = 0;
	for (let k = 0; k < q.length && ni < lower.length; k++) {
		const found = lower.indexOf(q[k], ni);
		if (found !== -1) {
			matched.add(found);
			ni = found + 1;
		}
	}
	return matched;
}

function buildHighlightedMarkup(name: string, rawQuery: string): string {
	const matched = getMatchedIndices(name, rawQuery);
	if (matched.size === 0) {
		return GLib.markup_escape_text(name, -1);
	}

	let out = "";
	let inHighlight = false;
	let chunk = "";

	const flush = () => {
		if (!chunk) return;
		const escaped = GLib.markup_escape_text(chunk, -1);
		out += inHighlight
			? `<span foreground="#ff5d62">${escaped}</span>`
			: escaped;
		chunk = "";
	};

	for (let i = 0; i < name.length; i++) {
		const isHit = matched.has(i);
		if (isHit !== inHighlight) {
			flush();
			inHighlight = isHit;
		}
		chunk += name[i];
	}
	flush();
	return out;
}

interface AppItemProps {
	item: AppItemType;
	index: Accessor<number>;
	selectedIndex: Accessor<number>;
	onSelect: (index: number) => void;
	onLaunch: (item: AppItemType) => void;
	query?: Accessor<string>;
}

export default function AppItem({
	item,
	index,
	selectedIndex,
	onSelect,
	onLaunch,
	query,
}: AppItemProps) {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const entryClass = createMemo(() =>
		selectedIndex() === index() ? "selected" : "",
	);
	const isCalc = item.id.startsWith("calculator-result-");
	const titleMarkup = createMemo(() => {
		const q = !isCalc && query ? query() : "";
		return buildHighlightedMarkup(item.name, q);
	});

	return (
		<button
			name="entry"
			class={entryClass}
			cursor={pointerCursor}
			height_request={60}
			hexpand={true}
			onClicked={() => onLaunch(item)}
			onRealize={(btn: Gtk.Button) => {
				const motion = new Gtk.EventControllerMotion();
				motion.connect("motion", () => onSelect(index()));
				btn.add_controller(motion);
			}}
		>
			<box
				spacing={item.icon ? 16 : 0}
				valign={Gtk.Align.CENTER}
				hexpand={true}
			>
				{item.icon ? <image icon_name={item.icon} pixel_size={36} /> : null}
				<box
					orientation={Gtk.Orientation.VERTICAL}
					spacing={2}
					hexpand={true}
					valign={Gtk.Align.CENTER}
				>
					<label
						class="app-title"
						use_markup={true}
						label={titleMarkup}
						halign={Gtk.Align.START}
						hexpand={true}
						xalign={0}
					/>
					{item.description ? (
						<label
							class="app-desc"
							label={item.description}
							halign={Gtk.Align.START}
							hexpand={true}
							xalign={0}
							ellipsize={Pango.EllipsizeMode.END}
						/>
					) : null}
				</box>
			</box>
		</button>
	);
}
