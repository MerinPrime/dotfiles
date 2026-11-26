import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import GLib from "gi://GLib?version=2.0";
import Pango from "gi://Pango?version=1.0";
import { type Accessor, createMemo, createState, For } from "gnim";
import { closeModal, type ModalWindow } from "../../services/modal";
import { SmoothScroller } from "./scroll";

interface TypedChar {
	id: number;
	ch: string;
	entering: boolean;
}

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
	heightRequest = 340,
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
	const [typedChars, setTypedChars] = createState<TypedChar[]>([]);
	const [overlayAllowed, setOverlayAllowed] = createState(true);
	const [selectionRange, setSelectionRange] = createState<[number, number] | null>(null);

	const scroller = new SmoothScroller();
	let searchEntry: Gtk.Entry | null = null;
	let searchIconRef: Gtk.Image | null = null;
	let charsBoxRef: Gtk.Box | null = null;
	let caretRef: Gtk.Box | null = null;
	const caretCss = new Gtk.CssProvider();
	let windowRef: any = null;
	let wasActive = false;
	let charSeq = 0;
	let prevText = "";
	let pulseTimer: number | null = null;
	let caretTimer: number | null = null;

	const useAnimatedOverlay = createMemo(() => {
		const q = query();
		return overlayAllowed() && q.length <= 32;
	});

	const showSmoothCaret = createMemo(
		() => useAnimatedOverlay() && selectionRange() === null,
	);

	function syncCaret(entry: Gtk.Entry | null) {
		if (caretTimer !== null) {
			GLib.source_remove(caretTimer);
			caretTimer = null;
		}
		caretTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
			caretTimer = null;
			if (!entry || !caretRef || !charsBoxRef) return GLib.SOURCE_REMOVE;
			const txt = entry.get_text() ?? "";
			const pos = Math.max(0, Math.min(entry.get_position(), txt.length));

			let x = 0;
			if (pos > 0) {
				let child = charsBoxRef.get_first_child();
				for (let i = 0; i < pos - 1 && child; i++) {
					child = child.get_next_sibling();
				}
				if (child) {
					const [ok, bounds] = child.compute_bounds(charsBoxRef);
					if (ok && bounds) {
						x = Math.round((bounds.get_x() + bounds.get_width()) * 10) / 10;
					}
				}
			}

			caretCss.load_from_string(
				`.smooth-caret { transform: translateX(${x}px); }`,
			);
			return GLib.SOURCE_REMOVE;
		});
	}

	function updateOverlayAllowed(entry: Gtk.Entry | null) {
		if (!entry) {
			setOverlayAllowed(false);
			setSelectionRange(null);
			return;
		}
		const txt = entry.get_text() ?? "";
		const [hasSel, selStart, selEnd] = entry.get_selection_bounds();
		const allowed = txt.length <= 32;
		setSelectionRange(hasSel ? [Math.min(selStart, selEnd), Math.max(selStart, selEnd)] : null);
		setOverlayAllowed(allowed);
		if (allowed && !hasSel) syncCaret(entry);
	}

	function triggerIconPulse() {
		if (!searchIconRef) return;
		searchIconRef.add_css_class("pulse");
		if (pulseTimer !== null) GLib.source_remove(pulseTimer);
		pulseTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 140, () => {
			pulseTimer = null;
			searchIconRef?.remove_css_class("pulse");
			return GLib.SOURCE_REMOVE;
		});
	}

	function syncTypedChars(nextText: string) {
		if (nextText.length > 32) {
			prevText = nextText;
			setTypedChars([]);
			return;
		}

		// Common prefix + suffix diff so existing characters never re-animate
		let start = 0;
		while (
			start < prevText.length &&
			start < nextText.length &&
			prevText[start] === nextText[start]
		) {
			start++;
		}

		let endPrev = prevText.length - 1;
		let endNext = nextText.length - 1;
		while (
			endPrev >= start &&
			endNext >= start &&
			prevText[endPrev] === nextText[endNext]
		) {
			endPrev--;
			endNext--;
		}

		const existing = typedChars();
		const prefix = existing.slice(0, start);
		const suffixCount = Math.max(0, prevText.length - 1 - endPrev);
		const suffix = suffixCount > 0 ? existing.slice(existing.length - suffixCount) : [];

		const inserted: TypedChar[] = [];
		for (let i = start; i <= endNext; i++) {
			inserted.push({
				id: ++charSeq,
				ch: nextText[i],
				entering: true,
			});
		}

		prevText = nextText;
		setTypedChars([...prefix, ...inserted, ...suffix]);

		if (inserted.length > 0) {
			triggerIconPulse();
		}
	}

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
						syncTypedChars("");
						setOverlayAllowed(true);
						setSelectedIndex(0);
						scroller.reset();
						if (searchEntry) {
							searchEntry.set_text("");
							searchEntry.grab_focus();
							syncCaret(searchEntry);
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
						onRealize={(self) => {
							searchIconRef = self;
						}}
					/>
					<overlay class="entry-overlay-wrap" height_request={24} hexpand={true} valign={Gtk.Align.CENTER}>
						<entry
							hexpand={true}
							class={createMemo(() => (useAnimatedOverlay() ? "overlay-active" : ""))}
							placeholder_text={placeholder}
							onRealize={(self) => {
								searchEntry = self;
								self.connect("notify::cursor-position", () => updateOverlayAllowed(self));
								self.connect("notify::selection-bound", () => updateOverlayAllowed(self));
							}}
							onChanged={(self) => {
								const txt = self.get_text() ?? "";
								setQuery(txt);
								syncTypedChars(txt);
								updateOverlayAllowed(self);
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
						<box
							$type="overlay"
							class="typed-chars-box"
							can_target={false}
							halign={Gtk.Align.START}
							valign={Gtk.Align.CENTER}
							spacing={0}
							visible={useAnimatedOverlay}
							onRealize={(self) => {
								charsBoxRef = self;
							}}
						>
							<For each={typedChars} id={(c: TypedChar) => String(c.id)}>
								{(c: TypedChar, idx) => {
									const isCharSelected = createMemo(() => {
										const range = selectionRange();
										if (!range) return false;
										const i = idx();
										return i >= range[0] && i < range[1];
									});
									return (
										<label
											class={createMemo(() =>
												`typed-char${isCharSelected() ? " selected" : ""}`,
											)}
											label={c.ch}
											valign={Gtk.Align.CENTER}
											onRealize={(lbl: Gtk.Label) => {
												if (c.entering) {
													lbl.add_css_class("entering");
													GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
														lbl.remove_css_class("entering");
														return GLib.SOURCE_REMOVE;
													});
												}
											}}
										/>
									);
								}}
							</For>
						</box>
						<box
							$type="overlay"
							class="smooth-caret"
							can_target={false}
							halign={Gtk.Align.START}
							valign={Gtk.Align.CENTER}
							visible={showSmoothCaret}
							onRealize={(self) => {
								caretRef = self;
								self.get_style_context().add_provider(
									caretCss,
									Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
								);
								syncCaret(searchEntry);
							}}
						/>
					</overlay>
					<button
						class="clear-btn"
						cursor={pointerCursor}
						visible={createMemo(() => query().length > 0)}
						onClicked={() => {
							if (searchEntry) searchEntry.set_text("");
						}}
					>
						<image icon_name="edit-clear-symbolic" pixel_size={14} />
					</button>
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
