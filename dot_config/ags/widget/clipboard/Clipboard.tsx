import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { execAsync } from "ags/process";
import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import Pango from "gi://Pango?version=1.0";
import { createMemo, createState } from "gnim";
import BaseLauncher from "../launcher/BaseLauncher";

interface ClipItem {
	id: string;
	raw: string;
	text: string;
	isImage: boolean;
	format?: string;
	resolution?: string;
	sizeLabel?: string;
	ext?: string;
}

const IMAGE_META_RE =
	/^\[\[\s*binary data\s+(.+?)\s+([a-zA-Z0-9]+)\s+(\d+x\d+)\s*\]\]$/i;
const CACHE_DIR = "/tmp/ags-cliphist-cache";
const inflightDecodes = new Map<string, Promise<string | null>>();

function getCachePath(item: ClipItem): string {
	const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, "_");
	const ext = (item.ext ?? "png").replace(/[^a-zA-Z0-9]/g, "");
	return `${CACHE_DIR}/${safeId}.${ext}`;
}

function computeThumbWidth(resolution?: string, height = 44): number {
	if (!resolution) return height;
	const [wStr, hStr] = resolution.split("x");
	const w = Number(wStr);
	const h = Number(hStr);
	if (!w || !h) return height;
	return Math.max(24, Math.min(160, Math.round((height * w) / h)));
}

function computePreviewSize(
	resolution: string | undefined,
	maxW: number,
	maxH: number,
): { width: number; height: number } {
	if (!resolution) return { width: Math.min(360, maxW), height: Math.min(200, maxH) };
	const [wStr, hStr] = resolution.split("x");
	const w = Number(wStr);
	const h = Number(hStr);
	if (!w || !h) return { width: Math.min(360, maxW), height: Math.min(200, maxH) };
	const scale = Math.min(maxW / w, maxH / h, 1.5);
	return {
		width: Math.max(80, Math.round(w * scale)),
		height: Math.max(60, Math.round(h * scale)),
	};
}

async function ensureCachedImage(item: ClipItem): Promise<string | null> {
	if (!item.isImage) return null;
	const cachePath = getCachePath(item);
	if (GLib.file_test(cachePath, GLib.FileTest.EXISTS)) {
		return cachePath;
	}

	const existing = inflightDecodes.get(cachePath);
	if (existing) return existing;

	const job = (async () => {
		try {
			await execAsync([
				"bash",
				"-c",
				'mkdir -p "$1" && tmp="$2.tmp.$$" && cliphist decode "$3" > "$tmp" && mv -f "$tmp" "$2"',
				"--",
				CACHE_DIR,
				cachePath,
				item.id,
			]);
			return GLib.file_test(cachePath, GLib.FileTest.EXISTS) ? cachePath : null;
		} catch (err) {
			console.error("Failed to decode clipboard image:", err);
			return null;
		} finally {
			inflightDecodes.delete(cachePath);
		}
	})();

	inflightDecodes.set(cachePath, job);
	return job;
}

const [previewOpen, setPreviewOpen] = createState(false);
const [activeSlot, setActiveSlot] = createState<"a" | "b">("a");
let currentPreviewOpen = false;
let currentSlot: "a" | "b" = "a";
let previewWinRef: Gtk.Window | null = null;
let previewImgWrapRef: Gtk.Overlay | null = null;
const previewCssA = new Gtk.CssProvider();
const previewCssB = new Gtk.CssProvider();
let hideTimer: number | null = null;
let openAnimTimer: number | null = null;
let sizeTickId: number | null = null;
let currentPreviewW = 320;
let currentPreviewH = 180;
let targetPreviewW = 320;
let targetPreviewH = 180;
let activePreviewId: string | null = null;

function applyPreviewSize(w: number, h: number): void {
	if (!previewImgWrapRef) return;
	previewImgWrapRef.set_size_request(Math.round(w), Math.round(h));
}

function animatePreviewSize(nextW: number, nextH: number): void {
	targetPreviewW = nextW;
	targetPreviewH = nextH;
	if (!previewImgWrapRef) {
		currentPreviewW = nextW;
		currentPreviewH = nextH;
		return;
	}
	if (
		Math.abs(targetPreviewW - currentPreviewW) < 0.75 &&
		Math.abs(targetPreviewH - currentPreviewH) < 0.75
	) {
		currentPreviewW = targetPreviewW;
		currentPreviewH = targetPreviewH;
		applyPreviewSize(targetPreviewW, targetPreviewH);
		return;
	}
	if (sizeTickId !== null) return;

	let lastTimeUs = GLib.get_monotonic_time();
	sizeTickId = previewImgWrapRef.add_tick_callback(() => {
		const nowUs = GLib.get_monotonic_time();
		const dt = Math.min(0.05, Math.max(0.001, (nowUs - lastTimeUs) / 1_000_000));
		lastTimeUs = nowUs;

		const dw = targetPreviewW - currentPreviewW;
		const dh = targetPreviewH - currentPreviewH;
		if (Math.abs(dw) < 0.75 && Math.abs(dh) < 0.75) {
			currentPreviewW = targetPreviewW;
			currentPreviewH = targetPreviewH;
			applyPreviewSize(targetPreviewW, targetPreviewH);
			sizeTickId = null;
			return GLib.SOURCE_REMOVE;
		}

		const k = 1 - Math.exp(-dt * 18.0);
		currentPreviewW += dw * k;
		currentPreviewH += dh * k;
		applyPreviewSize(currentPreviewW, currentPreviewH);
		return GLib.SOURCE_CONTINUE;
	});
}

function updatePreview(item: ClipItem | null, clipboardVisible: boolean): void {
	if (!clipboardVisible || !item || !item.isImage) {
		activePreviewId = null;
		if (openAnimTimer !== null) {
			GLib.source_remove(openAnimTimer);
			openAnimTimer = null;
		}
		currentPreviewOpen = false;
		setPreviewOpen(false);
		if (previewWinRef?.visible && hideTimer === null) {
			hideTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
				hideTimer = null;
				if (!currentPreviewOpen && previewWinRef) {
					previewWinRef.set_visible(false);
				}
				return GLib.SOURCE_REMOVE;
			});
		}
		return;
	}

	activePreviewId = item.id;
	if (hideTimer !== null) {
		GLib.source_remove(hideTimer);
		hideTimer = null;
	}

	let monH = 1440;
	let topMargin = Math.max(100, Math.round((monH - 428) / 2));
	let focusedConnector: string | null = null;
	try {
		const hypr = AstalHyprland.get_default();
		const fm = hypr?.get_focused_monitor?.();
		const scale = fm?.scale && fm.scale > 0 ? fm.scale : 1;
		monH = fm?.height ? Math.round(fm.height / scale) : 1440;
		topMargin = Math.max(100, Math.round((monH - 428) / 2));
		focusedConnector = fm?.name ?? null;
	} catch {}

	const win = previewWinRef ?? (app.get_window("clipboard-preview") as Gtk.Window | null);
	if (win) {
		previewWinRef = win;
		if (focusedConnector) {
			const gdkMon = app
				.get_monitors()
				.find((m) => m.get_connector() === focusedConnector);
			if (gdkMon) Gtk4LayerShell.set_monitor(win, gdkMon);
		}
		Gtk4LayerShell.set_margin(
			win,
			Gtk4LayerShell.Edge.BOTTOM,
			monH - topMargin + 10,
		);
	}

	const maxImgH = Math.max(120, Math.min(230, topMargin - 94));
	const { width, height } = computePreviewSize(item.resolution, 500, maxImgH);

	const showWithPath = (path: string) => {
		if (activePreviewId !== item.id) return;
		const escaped = path.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
		const wasVisible = Boolean(previewWinRef?.visible && currentPreviewOpen);

		if (!wasVisible) {
			if (sizeTickId !== null && previewImgWrapRef) {
				previewImgWrapRef.remove_tick_callback(sizeTickId);
				sizeTickId = null;
			}
			currentPreviewW = width;
			currentPreviewH = height;
			targetPreviewW = width;
			targetPreviewH = height;
			applyPreviewSize(width, height);

			const css = currentSlot === "a" ? previewCssA : previewCssB;
			css.load_from_string(
				`.clip-preview-img { background-image: url("file://${escaped}"); }`,
			);

			if (previewWinRef) {
				currentPreviewOpen = false;
				setPreviewOpen(false);
				previewWinRef.set_visible(true);
				if (openAnimTimer !== null) GLib.source_remove(openAnimTimer);
				openAnimTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
					openAnimTimer = null;
					if (activePreviewId === item.id) {
						currentPreviewOpen = true;
						setPreviewOpen(true);
					}
					return GLib.SOURCE_REMOVE;
				});
			}
		} else {
			animatePreviewSize(width, height);
			const nextSlot = currentSlot === "a" ? "b" : "a";
			currentSlot = nextSlot;
			const css = nextSlot === "a" ? previewCssA : previewCssB;
			css.load_from_string(
				`.clip-preview-img { background-image: url("file://${escaped}"); }`,
			);
			setActiveSlot(nextSlot);
		}
	};

	const cachePath = getCachePath(item);
	if (GLib.file_test(cachePath, GLib.FileTest.EXISTS)) {
		showWithPath(cachePath);
	} else {
		ensureCachedImage(item).then((path) => {
			if (path) showWithPath(path);
		});
	}
}

export function ClipboardPreview() {
	return (
		<window
			name="clipboard-preview"
			namespace="ags-clipboard-preview"
			class="ClipboardPreview"
			layer={Astal.Layer.OVERLAY}
			visible={false}
			resizable={false}
			anchor={Astal.WindowAnchor.BOTTOM}
			exclusivity={Astal.Exclusivity.IGNORE}
			keymode={Astal.Keymode.NONE}
			focusable={false}
			can_target={false}
			application={app}
			$={(self: Gtk.Window) => {
				previewWinRef = self;
			}}
		>
			<box
				class={createMemo(() =>
					`clip-preview-card ${previewOpen() ? "open" : ""}`,
				)}
				can_target={false}
			>
				<overlay
					class="clip-preview-img-wrap"
					width_request={320}
					height_request={180}
					overflow={Gtk.Overflow.HIDDEN}
					can_target={false}
					$={(ov: Gtk.Overlay) => {
						previewImgWrapRef = ov;
					}}
				>
					<box
						class={createMemo(() =>
							`clip-preview-img ${activeSlot() === "a" ? "active" : ""}`,
						)}
						hexpand={true}
						vexpand={true}
						can_target={false}
						$={(box: Gtk.Box) => {
							box
								.get_style_context()
								.add_provider(previewCssA, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
						}}
					/>
					<box
						$type="overlay"
						class={createMemo(() =>
							`clip-preview-img ${activeSlot() === "b" ? "active" : ""}`,
						)}
						hexpand={true}
						vexpand={true}
						can_target={false}
						$={(box: Gtk.Box) => {
							box
								.get_style_context()
								.add_provider(previewCssB, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
						}}
					/>
				</overlay>
			</box>
		</window>
	);
}

export default function Clipboard() {
	const [items, setItems] = createState<ClipItem[]>([]);
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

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
				const id = tabIdx === -1 ? line : line.slice(0, tabIdx).trim();
				const text = (tabIdx === -1 ? line : line.slice(tabIdx + 1))
					.replace(/\s+/g, " ")
					.trim();
				const match = text.match(IMAGE_META_RE);
				if (match) {
					const [, sizeLabel, fmt, resolution] = match;
					return {
						id,
						raw: line,
						text,
						isImage: true,
						sizeLabel,
						format: fmt.toUpperCase(),
						resolution,
						ext: fmt.toLowerCase(),
					};
				}
				return {
					id,
					raw: line,
					text,
					isImage: false,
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
			onSelectionChange={updatePreview}
			renderItem={(item, index, selectedIndex, selectIndex, launch) => {
				const entryClass = createMemo(() =>
					selectedIndex() === index() ? "selected" : "",
				);

				return (
					<button
						name="entry"
						class={entryClass}
						focusable={false}
						cursor={pointerCursor}
						height_request={60}
						hexpand={true}
						onClicked={() => launch(item)}
						onRealize={(btn: Gtk.Button) => {
							const motion = new Gtk.EventControllerMotion();
							motion.connect("motion", () => selectIndex(index()));
							btn.add_controller(motion);
						}}
					>
						{item.isImage ? (
							<box spacing={12} valign={Gtk.Align.CENTER} hexpand={true}>
								<box
									class="clip-thumb-wrap"
									width_request={computeThumbWidth(item.resolution, 44)}
									height_request={44}
									halign={Gtk.Align.CENTER}
									valign={Gtk.Align.CENTER}
									onRealize={(box: Gtk.Box) => {
										const css = new Gtk.CssProvider();
										box
											.get_style_context()
											.add_provider(css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
										const applyThumb = (path: string) => {
											const escaped = path.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
											css.load_from_string(
												`.clip-thumb-wrap { background-image: url("file://${escaped}"); }`,
											);
										};
										const cachePath = getCachePath(item);
										if (GLib.file_test(cachePath, GLib.FileTest.EXISTS)) {
											applyThumb(cachePath);
										} else {
											ensureCachedImage(item).then((path) => {
												if (path) {
													try {
														applyThumb(path);
													} catch {}
												}
											});
										}
									}}
								/>
								<box
									orientation={Gtk.Orientation.VERTICAL}
									spacing={2}
									hexpand={true}
									valign={Gtk.Align.CENTER}
								>
									<label
										class="app-title"
										label={`${item.format} Image`}
										halign={Gtk.Align.START}
										hexpand={true}
										xalign={0}
										ellipsize={Pango.EllipsizeMode.END}
										single_line_mode={true}
									/>
									<label
										class="app-desc"
										label={`${item.resolution} • ${item.sizeLabel}`}
										halign={Gtk.Align.START}
										hexpand={true}
										xalign={0}
										ellipsize={Pango.EllipsizeMode.END}
										single_line_mode={true}
									/>
								</box>
							</box>
						) : (
							<box valign={Gtk.Align.CENTER} hexpand={true}>
								<label
									class="app-title"
									label={item.text}
									halign={Gtk.Align.START}
									hexpand={true}
									xalign={0}
									ellipsize={Pango.EllipsizeMode.END}
									single_line_mode={true}
								/>
							</box>
						)}
					</button>
				);
			}}
		/>
	);
}
