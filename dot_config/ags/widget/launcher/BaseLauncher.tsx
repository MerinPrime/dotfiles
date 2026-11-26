import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import Pango from "gi://Pango?version=1.0";
import { type Accessor, createMemo, createState, For } from "gnim";
import { closeModal, type ModalWindow } from "../../services/modal";
import { SmoothScroller } from "./scroll";

export interface BaseLauncherProps<T> {
	name: string;
	className?: string;
	placeholder?: string;
	searchIcon?: string;
	emptyIcon?: string;
	emptyTitle?: string;
	emptySubtitle?: string;
	widthRequest?: number;
	heightRequest?: number;

	items: Accessor<T[]> | (() => T[]) | T[];
	getId: (item: T) => string;
	getItemLabel?: (item: T) => string;
	filterItems?: (query: string, items: T[]) => T[];

	onLaunch: (item: T) => void;
	onOpen?: () => void;

	renderItem?: (
		item: T,
		index: Accessor<number>,
		selectedIndex: Accessor<number>,
		selectIndex: (index: number) => void,
		onLaunch: (item: T) => void,
	) => any;
}

export default function BaseLauncher<T>({
	name,
	className = "Launcher",
	placeholder = "Search...",
	searchIcon = "system-search-symbolic",
	emptyIcon = "edit-find-symbolic",
	emptyTitle = "No items found",
	emptySubtitle,
	widthRequest = 520,
	heightRequest = 320,
	items,
	getId,
	getItemLabel,
	filterItems,
	onLaunch,
	onOpen,
	renderItem,
}: BaseLauncherProps<T>) {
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

	const rawItems = createMemo(() => {
		if (typeof items === "function") {
			return items();
		}
		return items ?? [];
	});

	const filteredItems = createMemo(() => {
		const currentQuery = query();
		const currentItems = rawItems();

		if (filterItems) {
			return filterItems(currentQuery, currentItems);
		}

		const cleanQ = currentQuery.trim().toLowerCase();
		if (!cleanQ) return currentItems;

		return currentItems.filter((item) => {
			if (getItemLabel) {
				return getItemLabel(item).toLowerCase().includes(cleanQ);
			}
			return true;
		});
	});

	const isEmpty = createMemo(() => filteredItems().length === 0);
	const hasItems = createMemo(() => filteredItems().length > 0);

	function handleLaunch(item: T) {
		onLaunch(item);
		try {
			if (windowRef) windowRef.set_visible(false);
			else closeModal(name as ModalWindow);
		} catch {}
	}

	const keyController = new Gtk.EventControllerKey();
	keyController.connect("key-pressed", (_, keyval) => {
		if (keyval === Gdk.KEY_Escape) {
			try {
				if (windowRef) windowRef.set_visible(false);
				else closeModal(name as ModalWindow);
			} catch {}
			return true;
		}
		if (keyval === Gdk.KEY_Down) {
			const max = filteredItems().length - 1;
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
			const list = filteredItems();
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
			name={name}
			namespace="ags-launcher"
			class={className}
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
						if (onOpen) onOpen();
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
				width_request={widthRequest}
			>
				<box name="input" spacing={6} valign={Gtk.Align.CENTER}>
					<image
						icon_name={searchIcon}
						pixel_size={16}
						class="search-icon"
					/>
					<entry
						hexpand={true}
						placeholder_text={placeholder}
						onRealize={(self) => {
							searchEntry = self;
						}}
						onChanged={(self) => {
							setQuery(self.get_text() ?? "");
							setSelectedIndex(0);
							scroller.reset();
						}}
						onActivate={() => {
							const current = filteredItems();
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
					height_request={heightRequest}
					width_request={widthRequest - 28}
					hexpand={true}
					hscrollbar_policy={Gtk.PolicyType.NEVER}
					vscrollbar_policy={Gtk.PolicyType.AUTOMATIC}
					kinetic_scrolling={false}
					onRealize={(self) => {
						scroller.setScrollWindow(self);
					}}
				>
					<box class="launcher-scroll-content" orientation={Gtk.Orientation.VERTICAL} hexpand={true}>
						<box
							orientation={Gtk.Orientation.VERTICAL}
							valign={Gtk.Align.CENTER}
							halign={Gtk.Align.CENTER}
							spacing={8}
							vexpand={true}
							class="empty-state"
							visible={isEmpty}
						>
							<image icon_name={emptyIcon} pixel_size={36} />
							<label label={emptyTitle} class="empty-title" />
							{emptySubtitle ? (
								<label label={emptySubtitle} class="empty-subtitle" />
							) : null}
						</box>

						<box
							orientation={Gtk.Orientation.VERTICAL}
							spacing={5}
							visible={hasItems}
							hexpand={true}
							onRealize={(self) => {
								scroller.setListContainer(self);
							}}
						>
							<For each={filteredItems} id={(item: T) => getId(item)}>
								{(item: T, index) => {
									if (renderItem) {
										return renderItem(
											item,
											index,
											selectedIndex,
											selectIndex,
											handleLaunch,
										);
									}
									const entryClass = createMemo(() =>
										selectedIndex() === index() ? "selected" : "",
									);
									const label = getItemLabel ? getItemLabel(item) : String(item);
									return (
										<button
											name="entry"
											class={entryClass}
											cursor={pointerCursor}
											height_request={60}
											hexpand={true}
											onClicked={() => handleLaunch(item)}
											onRealize={(btn: Gtk.Button) => {
												const motion = new Gtk.EventControllerMotion();
												motion.connect("enter", () => selectIndex(index()));
												btn.add_controller(motion);
											}}
										>
											<box valign={Gtk.Align.CENTER} hexpand={true}>
												<label
													class="app-title"
													label={label}
													halign={Gtk.Align.START}
													hexpand={true}
													xalign={0}
												/>
											</box>
										</button>
									);
								}}
							</For>
						</box>
					</box>
				</scrolledwindow>
			</box>
		</window>
	);
}
