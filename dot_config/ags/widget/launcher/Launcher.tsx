import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { execAsync } from "ags/process";
import { createMemo, createState, For } from "gnim";
import {
	type AppItem as AppItemType,
	loadDesktopApps,
} from "../../services/apps";
import { evaluateMath } from "../../services/calc";
import AppItem from "./AppItem";
import { SmoothScroller } from "./scroll";

function getAppScore(app: AppItemType, query: string): number {
	const name = app.name.toLowerCase();
	const desc = (app.description ?? "").toLowerCase();

	// 1. Точное совпадение имени
	if (name === query) return 1000;

	// 2. Имя начинается с запроса (например, "Telegram" при поиске "te")
	if (name.startsWith(query)) return 800;

	// 3. Отдельное слово в названии начинается с запроса (например, "Web Browser" при поиске "br")
	const words = name.split(/[\s\-_]+/);
	if (words.some((w) => w.startsWith(query))) return 600;

	// 4. Имя содержит запрос внутри
	if (name.includes(query)) return 400;

	// 5. Описание начинается с запроса
	if (desc.startsWith(query)) return 200;

	// 6. Описание содержит запрос (например, "private" с буквами "te")
	if (desc.includes(query)) return 100;

	return 0;
}

export default function Launcher() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const [query, setQuery] = createState("");
	const [selectedIndex, setSelectedIndex] = createState(0);

	const scroller = new SmoothScroller();
	let searchEntry: Gtk.Entry | null = null;
	let windowRef: any = null;
	let wasActive = false;

	function selectIndex(idx: number) {
		setSelectedIndex(idx);
		scroller.scrollToIndex(idx);
	}

	const filteredApps = createMemo(() => {
		const rawQ = query().trim();
		const q = rawQ.toLowerCase();
		const math = evaluateMath(rawQ);
		const allApps = loadDesktopApps();

		const list: AppItemType[] = [];
		if (math !== null) {
			list.push({
				id: `calculator-result-${rawQ}`,
				name: `${math.formattedExpression} = ${math.formattedResult}`,
				description: "Copy Result",
				launch: () => {
					execAsync([
						"bash",
						"-c",
						"printf '%s' \"$1\" | wl-copy",
						"--",
						math.rawResult,
					]).catch(() => {});
				},
			});
		}

		if (!q) return allApps.slice(0, 30);

		// Считаем score, фильтруем не подошедшие и сортируем
		const scored = allApps
			.map((app) => ({ app, score: getAppScore(app, q) }))
			.filter((item) => item.score > 0)
			.sort((a, b) => {
				// Сначала по очкам (по убыванию)
				if (b.score !== a.score) return b.score - a.score;
				// При равных очках — более короткие названия вперед, затем по алфавиту
				if (a.app.name.length !== b.app.name.length) {
					return a.app.name.length - b.app.name.length;
				}
				return a.app.name.localeCompare(b.app.name);
			})
			.map((item) => item.app);

		return [...list, ...scored].slice(0, 30);
	});

	const isEmpty = createMemo(() => filteredApps().length === 0);
	const hasItems = createMemo(() => filteredApps().length > 0);

	function handleLaunch(appItem: AppItemType) {
		appItem.launch();
		try {
			if (windowRef) windowRef.set_visible(false);
			else app.toggle_window("launcher");
		} catch {}
	}

	const keyController = new Gtk.EventControllerKey();
	keyController.connect("key-pressed", (_, keyval) => {
		if (keyval === Gdk.KEY_Escape) {
			try {
				if (windowRef) windowRef.set_visible(false);
				else app.toggle_window("launcher");
			} catch {}
			return true;
		}
		if (keyval === Gdk.KEY_Down) {
			const max = filteredApps().length - 1;
			if (max >= 0) {
				selectIndex(Math.min(selectedIndex() + 1, max));
			}
			return true;
		}
		if (keyval === Gdk.KEY_Up) {
			selectIndex(Math.max(selectedIndex() - 1, 0));
			return true;
		}
		if (keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) {
			const list = filteredApps();
			const sel = selectedIndex();
			if (list[sel]) {
				handleLaunch(list[sel]);
			} else if (list.length > 0) {
				handleLaunch(list[0]);
			}
			return true;
		}
		return false;
	});

	const scrollController = new Gtk.EventControllerScroll({
		flags:
			Gtk.EventControllerScrollFlags.VERTICAL |
			Gtk.EventControllerScrollFlags.SMOOTH,
	});

	scrollController.connect("scroll", (_, _dx, dy) => {
		return scroller.handleScroll(dy);
	});

	return (
		<window
			name="launcher"
			namespace="ags-launcher"
			class="Launcher"
			visible={false}
			exclusivity={Astal.Exclusivity.IGNORE}
			keymode={Astal.Keymode.ON_DEMAND}
			application={app}
			onRealize={(self: any) => {
				windowRef = self;
				if (self?.add_controller) {
					self.add_controller(keyController);
					self.add_controller(scrollController);
				}
				self.connect("notify::is-active", () => {
					if (self.is_active) {
						wasActive = true;
					} else if (wasActive && self.visible) {
						wasActive = false;
						self.set_visible(false);
					}
				});
				self.connect("notify::visible", () => {
					if (self.visible) {
						setQuery("");
						setSelectedIndex(0);
						scroller.reset();
						if (searchEntry) {
							searchEntry.set_text("");
							searchEntry.grab_focus();
						}
					} else {
						wasActive = false;
					}
				});
			}}
		>
			<box
				name="outer-box"
				orientation={Gtk.Orientation.VERTICAL}
				width_request={520}
			>
				<box name="input" spacing={6} valign={Gtk.Align.CENTER}>
					<image
						icon_name="system-search-symbolic"
						pixel_size={16}
						class="search-icon"
					/>
					<entry
						hexpand={true}
						placeholder_text="Search..."
						onRealize={(self) => {
							searchEntry = self;
						}}
						onChanged={(self) => {
							setQuery(self.get_text() ?? "");
							setSelectedIndex(0);
							scroller.reset();
						}}
						onActivate={() => {
							const current = filteredApps();
							const sel = selectedIndex();
							if (current[sel]) {
								handleLaunch(current[sel]);
							} else if (current.length > 0) {
								handleLaunch(current[0]);
							}
						}}
					/>
					{query() ? (
						<button
							class="clear-btn"
							cursor={pointerCursor}
							onClicked={() => {
								if (searchEntry) searchEntry.set_text("");
							}}
						>
							<image icon_name="edit-clear-symbolic" pixel_size={14} />
						</button>
					) : null}
				</box>

				<scrolledwindow
					name="scroll"
					height_request={320}
					hscrollbar_policy={Gtk.PolicyType.NEVER}
					vscrollbar_policy={Gtk.PolicyType.AUTOMATIC}
					kinetic_scrolling={false}
					onRealize={(self) => {
						scroller.setScrollWindow(self);
					}}
				>
					<box orientation={Gtk.Orientation.VERTICAL}>
						<box
							orientation={Gtk.Orientation.VERTICAL}
							valign={Gtk.Align.CENTER}
							halign={Gtk.Align.CENTER}
							spacing={8}
							vexpand={true}
							class="empty-state"
							visible={isEmpty}
						>
							<image icon_name="edit-find-symbolic" pixel_size={36} />
							<label label="No applications found" class="empty-title" />
							<label
								label="Try changing your search query"
								class="empty-subtitle"
							/>
						</box>

						<box
							orientation={Gtk.Orientation.VERTICAL}
							spacing={5}
							visible={hasItems}
							onRealize={(self) => {
								scroller.setListContainer(self);
							}}
						>
							<For each={filteredApps} id={(item: AppItemType) => item.id}>
								{(item: AppItemType, index) => (
									<AppItem
										item={item}
										index={index}
										selectedIndex={selectedIndex}
										onSelect={selectIndex}
										onLaunch={handleLaunch}
									/>
								)}
							</For>
						</box>
					</box>
				</scrolledwindow>
			</box>
		</window>
	);
}
