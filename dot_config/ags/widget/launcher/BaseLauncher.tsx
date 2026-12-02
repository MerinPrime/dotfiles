import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import Pango from "gi://Pango?version=1.0";
import { type Accessor, createEffect, createMemo, createState, For } from "gnim";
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
	onSelectionChange?: (item: T | null, visible: boolean) => void;
	onKeyPress?: (keyval: number, selectedItem: T | null) => boolean;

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
	onSelectionChange,
	onKeyPress,
	renderItem,
}: BaseLauncherProps<T>) {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const [query, setQuery] = createState("");
	const [selectedIndex, setSelectedIndex] = createState(0);
	const [hasSelection, setHasSelection] = createState(false);
	const [isWindowOpen, setIsWindowOpen] = createState(false);

	const scroller = new SmoothScroller();
	let searchEntry: Gtk.Entry | null = null;
	let searchIconRef: Gtk.Image | null = null;
	let charsBoxRef: Gtk.Box | null = null;
	let caretRef: Gtk.Box | null = null;
	const caretCss = new Gtk.CssProvider();
	let windowRef: any = null;
	let wasActive = false;
	let charNodes: Gtk.Label[] = [];
	let prevText = "";
	let pulseTimer: number | null = null;
	let caretTimer: number | null = null;
	let caretBlinkTimer: number | null = null;
	let lastMouseX = -1;
	let lastMouseY = -1;
	let mouseMoved = false;
	let mouseIdleTimer: number | null = null;
	let focusIdleId: number | null = null;

	function selectByPointer(idx: number) {
		if (!mouseMoved) return;
		setSelectedIndex(idx);
	}

	const showSmoothCaret = createMemo(() => !hasSelection());

	function pauseCaretBlink() {
		if (!caretRef) return;
		caretRef.add_css_class("active");
		if (caretBlinkTimer !== null) {
			GLib.source_remove(caretBlinkTimer);
		}
		caretBlinkTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 450, () => {
			caretBlinkTimer = null;
			caretRef?.remove_css_class("active");
			return GLib.SOURCE_REMOVE;
		});
	}

	function syncCaret(entry: Gtk.Entry | null) {
		pauseCaretBlink();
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
			if (pos > 0 && charNodes[pos - 1]) {
				const [ok, bounds] = charNodes[pos - 1].compute_bounds(charsBoxRef);
				if (ok && bounds) {
					x = Math.round((bounds.get_x() + bounds.get_width()) * 10) / 10;
				}
			}

			caretCss.load_from_string(
				`.smooth-caret { transform: translateX(${x}px); }`,
			);
			return GLib.SOURCE_REMOVE;
		});
	}

	function updateSelectionAndCaret(entry: Gtk.Entry | null) {
		if (!entry) {
			setHasSelection(false);
			return;
		}
		const [hasSel, selStart, selEnd] = entry.get_selection_bounds();
		const minSel = Math.min(selStart, selEnd);
		const maxSel = Math.max(selStart, selEnd);
		setHasSelection(hasSel);

		for (let i = 0; i < charNodes.length; i++) {
			if (hasSel && i >= minSel && i < maxSel) {
				charNodes[i].add_css_class("selected");
			} else {
				charNodes[i].remove_css_class("selected");
			}
		}

		if (!hasSel) syncCaret(entry);
	}

	function triggerIconAnim(cls: "pulse" | "shrink") {
		if (!searchIconRef) return;
		searchIconRef.remove_css_class(cls === "pulse" ? "shrink" : "pulse");
		searchIconRef.add_css_class(cls);
		if (pulseTimer !== null) GLib.source_remove(pulseTimer);
		pulseTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
			pulseTimer = null;
			searchIconRef?.remove_css_class(cls);
			return GLib.SOURCE_REMOVE;
		});
	}

	function syncTypedChars(nextText: string) {
		if (!charsBoxRef) {
			prevText = nextText;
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

		const removeCount = Math.max(0, endPrev - start + 1);
		if (removeCount > 0) {
			const removed = charNodes.splice(start, removeCount);
			const box = charsBoxRef;
			if (removeCount <= 4 && nextText.length > 0) {
				for (const node of removed) {
					node.remove_css_class("selected");
					node.add_css_class("exiting");
					GLib.timeout_add(GLib.PRIORITY_DEFAULT, 115, () => {
						try {
							if (node.get_parent() === box) box.remove(node);
						} catch {}
						return GLib.SOURCE_REMOVE;
					});
				}
			} else {
				for (const node of removed) {
					box.remove(node);
				}
			}
		}

		let insertedCount = 0;
		for (let i = start; i <= endNext; i++) {
			const lbl = new Gtk.Label({
				label: nextText[i],
				valign: Gtk.Align.CENTER,
			});
			lbl.add_css_class("typed-char");
			lbl.add_css_class("entering");
			const prevSibling = i > 0 ? charNodes[i - 1] ?? null : null;
			charsBoxRef.insert_child_after(lbl, prevSibling);
			charNodes.splice(i, 0, lbl);
			insertedCount++;

			GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
				lbl.remove_css_class("entering");
				return GLib.SOURCE_REMOVE;
			});
		}

		prevText = nextText;
		if (insertedCount > 0) {
			triggerIconAnim("pulse");
		} else if (removeCount > 0) {
			triggerIconAnim("shrink");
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

	let scrollWindowRef: Gtk.ScrolledWindow | null = null;
	let currentScrollHeight = heightRequest;
	let targetScrollHeight = heightRequest;
	let heightTickId: number | null = null;

	function computeTargetScrollHeight(count: number): number {
		if (count <= 0) return 180;
		const rows = Math.min(5, count);
		return Math.min(heightRequest, rows * 64 + Math.max(0, rows - 1) * 5);
	}

	function applyScrollHeight(h: number) {
		if (!scrollWindowRef) return;
		const rounded = Math.round(h);
		scrollWindowRef.set_size_request(widthRequest - 28, rounded);
		scrollWindowRef.set_min_content_height(rounded);
		scrollWindowRef.set_max_content_height(rounded);
		scrollWindowRef.queue_resize();
	}

	function setScrollHeightImmediate(h: number) {
		if (heightTickId !== null && scrollWindowRef) {
			scrollWindowRef.remove_tick_callback(heightTickId);
			heightTickId = null;
		}
		currentScrollHeight = h;
		targetScrollHeight = h;
		applyScrollHeight(h);
	}

	function animateScrollHeight(nextTarget: number) {
		targetScrollHeight = nextTarget;
		if (!scrollWindowRef) {
			currentScrollHeight = nextTarget;
			return;
		}
		if (Math.abs(targetScrollHeight - currentScrollHeight) < 0.5) {
			setScrollHeightImmediate(targetScrollHeight);
			return;
		}
		if (heightTickId !== null) return;

		let lastTimeUs = GLib.get_monotonic_time();
		heightTickId = scrollWindowRef.add_tick_callback(() => {
			const nowUs = GLib.get_monotonic_time();
			const dt = Math.min(0.05, Math.max(0.001, (nowUs - lastTimeUs) / 1_000_000));
			lastTimeUs = nowUs;

			const diff = targetScrollHeight - currentScrollHeight;
			if (Math.abs(diff) < 0.75) {
				currentScrollHeight = targetScrollHeight;
				applyScrollHeight(targetScrollHeight);
				heightTickId = null;
				return GLib.SOURCE_REMOVE;
			}

			currentScrollHeight += diff * (1 - Math.exp(-dt * 18.0));
			applyScrollHeight(currentScrollHeight);
			return GLib.SOURCE_CONTINUE;
		});
	}

	createEffect(() => {
		const count = filteredItems().length;
		const nextH = computeTargetScrollHeight(count);
		if (windowRef?.visible) {
			animateScrollHeight(nextH);
		} else {
			setScrollHeightImmediate(nextH);
		}
	});

	if (onSelectionChange) {
		let notifyIdleId: number | null = null;
		createEffect(() => {
			const open = isWindowOpen();
			const list = filteredItems();
			const idx = selectedIndex();
			const item = open ? (list[idx] ?? null) : null;
			if (notifyIdleId !== null) {
				GLib.source_remove(notifyIdleId);
				notifyIdleId = null;
			}
			notifyIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
				notifyIdleId = null;
				onSelectionChange(item, open);
				return GLib.SOURCE_REMOVE;
			});
		});
	}

	function handleLaunch(item: T) {
		onLaunch(item);
		try {
			if (windowRef) windowRef.set_visible(false);
			else closeModal(name as ModalWindow);
		} catch {}
	}

	const keyController = new Gtk.EventControllerKey({
		propagation_phase: Gtk.PropagationPhase.CAPTURE,
	});
	keyController.connect("key-pressed", (_, keyval) => {
		if (onKeyPress) {
			const list = filteredItems();
			const item = list[selectedIndex()] ?? null;
			if (onKeyPress(keyval, item)) return true;
		}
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
		if (keyval === Gdk.KEY_Tab || keyval === Gdk.KEY_ISO_Left_Tab) {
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

	return (
		<window
			name={name}
			namespace="ags-launcher"
			class={className}
			layer={Astal.Layer.OVERLAY}
			visible={false}
			resizable={false}
			anchor={Astal.WindowAnchor.TOP}
			exclusivity={Astal.Exclusivity.IGNORE}
			keymode={Astal.Keymode.ON_DEMAND}
			application={app}
			onRealize={(self: any) => {
				windowRef = self;
				const windowMotion = new Gtk.EventControllerMotion();
				windowMotion.connect("motion", (_ctrl, x, y) => {
					if (lastMouseX < 0) {
						lastMouseX = x;
						lastMouseY = y;
						return;
					}
					if (
						Math.abs(x - lastMouseX) > 1.5 ||
						Math.abs(y - lastMouseY) > 1.5
					) {
						lastMouseX = x;
						lastMouseY = y;
						mouseMoved = true;
						if (mouseIdleTimer !== null) GLib.source_remove(mouseIdleTimer);
						mouseIdleTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
							mouseIdleTimer = null;
							mouseMoved = false;
							return GLib.SOURCE_REMOVE;
						});
					}
				});
				if (self?.add_controller) {
					self.add_controller(keyController);
					self.add_controller(windowMotion);
				}
				self.connect("notify::is-active", () => {
					if (self.is_active) {
						wasActive = true;
						if (searchEntry) {
							if (!searchEntry.has_focus) searchEntry.grab_focus();
							syncCaret(searchEntry);
						}
					} else if (wasActive && self.visible) {
						wasActive = false;
						self.set_visible(false);
					}
				});
				self.connect("notify::visible", () => {
					if (focusIdleId !== null) {
						GLib.source_remove(focusIdleId);
						focusIdleId = null;
					}
					if (self.visible) {
						setIsWindowOpen(true);
						if (self.is_active) wasActive = true;
						try {
							const hypr = AstalHyprland.get_default();
							const fm = hypr?.get_focused_monitor?.();
							const scale = fm?.scale && fm.scale > 0 ? fm.scale : 1;
							const monH = fm?.height ? Math.round(fm.height / scale) : 1440;
							const topMargin = Math.max(100, Math.round((monH - 428) / 2));
							Gtk4LayerShell.set_margin(self, Gtk4LayerShell.Edge.TOP, topMargin);
						} catch {}
						lastMouseX = -1;
						lastMouseY = -1;
						mouseMoved = false;
						if (mouseIdleTimer !== null) {
							GLib.source_remove(mouseIdleTimer);
							mouseIdleTimer = null;
						}
						if (onOpen) onOpen();
						setQuery("");
						syncTypedChars("");
						setHasSelection(false);
						setSelectedIndex(0);
						scroller.reset();
						setScrollHeightImmediate(computeTargetScrollHeight(filteredItems().length));
						if (searchEntry) {
							searchEntry.set_text("");
							searchEntry.grab_focus();
							syncCaret(searchEntry);
							focusIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
								focusIdleId = null;
								if (self.visible && searchEntry) {
									if (!searchEntry.has_focus) searchEntry.grab_focus();
									syncCaret(searchEntry);
								}
								return GLib.SOURCE_REMOVE;
							});
						}
					} else {
						setIsWindowOpen(false);
						wasActive = false;
					}
					const backdrop = app.get_window(`${name}-backdrop`);
					if (backdrop && backdrop.visible !== self.visible) {
						backdrop.set_visible(self.visible);
					}
				});
			}}
		>
			<box
				orientation={Gtk.Orientation.VERTICAL}
				width_request={widthRequest}
				height_request={heightRequest + 90}
				valign={Gtk.Align.START}
			>
				<box
					name="outer-box"
					orientation={Gtk.Orientation.VERTICAL}
					width_request={widthRequest}
					valign={Gtk.Align.START}
				>
				<box
					name="input"
					spacing={6}
					valign={Gtk.Align.CENTER}
					onRealize={(self) => {
						const click = new Gtk.GestureClick();
						click.set_button(1);
						click.connect("released", () => {
							if (searchEntry) {
								searchEntry.grab_focus();
								syncCaret(searchEntry);
							}
						});
						self.add_controller(click);
					}}
				>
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
							class="overlay-active"
							placeholder_text={placeholder}
							onRealize={(self) => {
								searchEntry = self;
								self.connect("notify::cursor-position", () => updateSelectionAndCaret(self));
								self.connect("notify::selection-bound", () => updateSelectionAndCaret(self));
							}}
							onChanged={(self) => {
								mouseMoved = false;
								const txt = self.get_text() ?? "";
								setQuery(txt);
								syncTypedChars(txt);
								updateSelectionAndCaret(self);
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
							onRealize={(self) => {
								charsBoxRef = self;
							}}
						/>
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
				</box>

				<scrolledwindow
					name="scroll"
					height_request={heightRequest}
					width_request={widthRequest - 28}
					hexpand={true}
					focusable={false}
					hscrollbar_policy={Gtk.PolicyType.NEVER}
					vscrollbar_policy={Gtk.PolicyType.AUTOMATIC}
					kinetic_scrolling={false}
					onRealize={(self) => {
						scrollWindowRef = self;
						scroller.setScrollWindow(self);
						setScrollHeightImmediate(computeTargetScrollHeight(filteredItems().length));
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
											selectByPointer,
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
											focusable={false}
											cursor={pointerCursor}
											height_request={60}
											hexpand={true}
											onClicked={() => handleLaunch(item)}
											onRealize={(btn: Gtk.Button) => {
												const motion = new Gtk.EventControllerMotion();
												motion.connect("motion", () => selectByPointer(index()));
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
													ellipsize={Pango.EllipsizeMode.END}
													single_line_mode={true}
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
			</box>
		</window>
	);
}
