import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import Pango from "gi://Pango?version=1.0";
import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { createMemo, createState, For } from "gnim";
import { closeModal } from "../../services/modal";
import {
	type CaptureMode,
	captureToObsidian,
	deleteObsidianTodo,
	type ObsidianNote,
	type ObsidianTodo,
	obsidianRecentNotes,
	obsidianTodos,
	openNoteInObsidian,
	refreshObsidianData,
	toggleObsidianTodo,
} from "../../services/obsidian";
import Backdrop from "../common/Backdrop";

export function ObsidianBackdrop() {
	return (
		<Backdrop
			name="obsidian-backdrop"
			targetModal="obsidian"
			className="ObsidianBackdrop"
		/>
	);
}

const MODES: { id: CaptureMode; label: string; placeholder: string }[] = [
	{ id: "todo", label: "Задача", placeholder: "Новая задача..." },
	{
		id: "daily",
		label: "Дневник",
		placeholder: "Запись в сегодняшний дневник...",
	},
	{ id: "idea", label: "Идея", placeholder: "Быстрая идея..." },
];

export default function ObsidianHub() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const [isOpen, setIsOpen] = createState(false);
	const [mode, setMode] = createState<CaptureMode>("todo");
	const [savedFlash, setSavedFlash] = createState(false);
	const [hasSelection, setHasSelection] = createState(false);

	let entryRef: Gtk.Entry | null = null;
	let entryWrapRef: Gtk.Overlay | null = null;
	let inputIconRef: Gtk.Image | null = null;
	let charsBoxRef: Gtk.Box | null = null;
	let caretRef: Gtk.Box | null = null;
	const caretCss = new Gtk.CssProvider();
	const charsScrollCss = new Gtk.CssProvider();
	const charNodes: Gtk.Label[] = [];
	let prevText = "";
	let pulseTimer: number | null = null;
	let caretTimer: number | null = null;
	let caretBlinkTimer: number | null = null;
	let openTimer: number | null = null;
	let flashTimer: number | null = null;
	let wasActive = false;

	const showSmoothCaret = createMemo(() => !hasSelection());
	const [localDoneDelta, setLocalDoneDelta] = createState<
		Record<string, boolean>
	>({});

	const activeCount = createMemo(() => {
		const deltas = localDoneDelta();
		return obsidianTodos().filter((t) => !(deltas[t.id] ?? t.done)).length;
	});
	const hasTodos = createMemo(() => obsidianTodos().length > 0);
	const hasNoTodos = createMemo(() => obsidianTodos().length === 0);
	const hasNotes = createMemo(() => obsidianRecentNotes().length > 0);

	const placeholderText = createMemo(
		() => MODES.find((m) => m.id === mode())?.placeholder ?? "Quick note...",
	);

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

			const wrapW = entryWrapRef ? entryWrapRef.get_width() : 420;
			const maxVisibleX = Math.max(40, wrapW - 4);
			const scrollOffset = x > maxVisibleX ? x - maxVisibleX : 0;
			const visibleCaretX = Math.round((x - scrollOffset) * 10) / 10;

			charsScrollCss.load_from_string(
				`.typed-chars-box { transform: translateX(-${scrollOffset}px); }`,
			);
			caretCss.load_from_string(
				`.smooth-caret { transform: translateX(${visibleCaretX}px); }`,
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
		if (!inputIconRef) return;
		inputIconRef.remove_css_class(cls === "pulse" ? "shrink" : "pulse");
		inputIconRef.add_css_class(cls);
		if (pulseTimer !== null) GLib.source_remove(pulseTimer);
		pulseTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
			pulseTimer = null;
			inputIconRef?.remove_css_class(cls);
			return GLib.SOURCE_REMOVE;
		});
	}

	function syncTypedChars(nextText: string) {
		if (!charsBoxRef) {
			prevText = nextText;
			return;
		}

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
			const prevSibling = i > 0 ? (charNodes[i - 1] ?? null) : null;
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

	function submitCapture() {
		if (!entryRef) return;
		const txt = entryRef.get_text() ?? "";
		if (!txt.trim()) return;
		if (captureToObsidian(mode(), txt)) {
			entryRef.set_text("");
			syncTypedChars("");
			setSavedFlash(true);
			if (flashTimer !== null) GLib.source_remove(flashTimer);
			flashTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 900, () => {
				flashTimer = null;
				setSavedFlash(false);
				return GLib.SOURCE_REMOVE;
			});
		}
	}

	const keyController = new Gtk.EventControllerKey();
	keyController.connect("key-pressed", (_ctrl, keyval, _keycode, state) => {
		if (keyval === Gdk.KEY_Escape) {
			closeModal("obsidian");
			return true;
		}
		if (
			keyval === Gdk.KEY_ISO_Left_Tab ||
			(keyval === Gdk.KEY_Tab && (state & Gdk.ModifierType.SHIFT_MASK) !== 0)
		) {
			const idx = MODES.findIndex((m) => m.id === mode());
			setMode(MODES[(idx - 1 + MODES.length) % MODES.length].id);
			return true;
		}
		if (keyval === Gdk.KEY_Tab) {
			const idx = MODES.findIndex((m) => m.id === mode());
			setMode(MODES[(idx + 1) % MODES.length].id);
			return true;
		}
		if ((state & Gdk.ModifierType.CONTROL_MASK) !== 0) {
			if (keyval === Gdk.KEY_1) {
				setMode("todo");
				return true;
			}
			if (keyval === Gdk.KEY_2) {
				setMode("daily");
				return true;
			}
			if (keyval === Gdk.KEY_3) {
				setMode("idea");
				return true;
			}
		}
		if (keyval === Gdk.KEY_Up || keyval === Gdk.KEY_Down) {
			entryRef?.grab_focus();
			return true;
		}
		return false;
	});

	return (
		<window
			name="obsidian"
			namespace="ags-obsidian"
			class="ObsidianHub"
			layer={Astal.Layer.OVERLAY}
			visible={false}
			resizable={false}
			exclusivity={Astal.Exclusivity.IGNORE}
			keymode={Astal.Keymode.ON_DEMAND}
			anchor={Astal.WindowAnchor.TOP}
			application={app}
			onRealize={(self: any) => {
				self.add_controller?.(keyController);
				self.connect("notify::is-active", () => {
					if (self.is_active) {
						wasActive = true;
					} else if (wasActive && self.visible) {
						wasActive = false;
						closeModal("obsidian");
					}
				});
				self.connect("notify::visible", () => {
					if (openTimer !== null) {
						GLib.source_remove(openTimer);
						openTimer = null;
					}
					if (self.visible) {
						if (self.is_active) wasActive = true;
						try {
							const hypr = AstalHyprland.get_default();
							const fm = hypr?.get_focused_monitor?.();
							const scale = fm?.scale && fm.scale > 0 ? fm.scale : 1;
							const monH = fm?.height ? Math.round(fm.height / scale) : 1440;
							Gtk4LayerShell.set_margin(
								self,
								Gtk4LayerShell.Edge.TOP,
								Math.max(90, Math.round((monH - 520) / 2)),
							);
						} catch {}

						refreshObsidianData();
						setLocalDoneDelta({});
						syncTypedChars("");
						setHasSelection(false);
						if (entryRef) {
							entryRef.set_text("");
						}
						setIsOpen(false);
						openTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
							openTimer = null;
							setIsOpen(true);
							if (entryRef) {
								entryRef.grab_focus();
								syncCaret(entryRef);
							}
							return GLib.SOURCE_REMOVE;
						});
					} else {
						wasActive = false;
						setIsOpen(false);
					}

					const backdrop = app.get_window("obsidian-backdrop");
					if (backdrop && backdrop.visible !== self.visible) {
						backdrop.set_visible(self.visible);
					}
				});
			}}
		>
			<box
				name="obsidian-card"
				class={createMemo(() => (isOpen() ? "open" : ""))}
				orientation={Gtk.Orientation.VERTICAL}
				width_request={520}
				spacing={14}
			>
				{/* Header */}
				<box orientation={Gtk.Orientation.HORIZONTAL} valign={Gtk.Align.CENTER}>
					<box spacing={8} valign={Gtk.Align.CENTER} hexpand={true}>
						<image
							icon_name="accessories-text-editor-symbolic"
							pixel_size={16}
							class="obsidian-header-icon"
						/>
						<label label="Obsidian" class="obsidian-title" />
						<label label="·  diary" class="obsidian-vault-sub" />
						<label
							label="Сохранено"
							class={createMemo(
								() => `obsidian-saved-pill ${savedFlash() ? "visible" : ""}`,
							)}
						/>
					</box>
				</box>

				{/* Quick Capture Input + Mode Pills */}
				<box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
					<box
						class={createMemo(
							() => `obsidian-input-box ${savedFlash() ? "saved" : ""}`,
						)}
						spacing={8}
						valign={Gtk.Align.CENTER}
					>
						<image
							icon_name="list-add-symbolic"
							pixel_size={15}
							class="obsidian-input-icon"
							onRealize={(self) => {
								inputIconRef = self;
							}}
						/>
						<overlay
							class="entry-overlay-wrap"
							height_request={24}
							overflow={Gtk.Overflow.HIDDEN}
							hexpand={true}
							valign={Gtk.Align.CENTER}
							onRealize={(self) => {
								entryWrapRef = self;
							}}
						>
							<entry
								hexpand={true}
								class="overlay-active"
								placeholder_text={placeholderText}
								onRealize={(self) => {
									entryRef = self;
									self.connect("notify::cursor-position", () =>
										updateSelectionAndCaret(self),
									);
									self.connect("notify::selection-bound", () =>
										updateSelectionAndCaret(self),
									);
								}}
								onChanged={(self) => {
									const txt = self.get_text() ?? "";
									syncTypedChars(txt);
									updateSelectionAndCaret(self);
								}}
								onActivate={submitCapture}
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
									self
										.get_style_context()
										.add_provider(
											charsScrollCss,
											Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
										);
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
									self
										.get_style_context()
										.add_provider(
											caretCss,
											Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
										);
									syncCaret(entryRef);
								}}
							/>
						</overlay>
					</box>

					{/* <box orientation={Gtk.Orientation.HORIZONTAL} spacing={6}> */}
					{/* 	{MODES.map((m) => ( */}
					{/* 		<button */}
					{/* 			class={createMemo(() => */}
					{/* 				`obsidian-mode-pill ${mode() === m.id ? "active" : ""}`, */}
					{/* 			)} */}
					{/* 			focusable={false} */}
					{/* 			cursor={pointerCursor} */}
					{/* 			onClicked={() => { */}
					{/* 				setMode(m.id); */}
					{/* 				entryRef?.grab_focus(); */}
					{/* 			}} */}
					{/* 		> */}
					{/* 			<label label={m.label} /> */}
					{/* 		</button> */}
					{/* 	))} */}
					{/* </box> */}
				</box>

				{/* Live To-Do Checklist */}
				<box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
					<box
						orientation={Gtk.Orientation.HORIZONTAL}
						valign={Gtk.Align.CENTER}
					>
						<label
							label="Задачи"
							class="obsidian-section-title"
							hexpand={true}
							halign={Gtk.Align.START}
						/>
						<label
							label={createMemo(() => `${activeCount()} активн.`)}
							class="obsidian-section-count"
						/>
					</box>

					<box
						class="obsidian-empty-box"
						height_request={170}
						visible={hasNoTodos}
						halign={Gtk.Align.CENTER}
						valign={Gtk.Align.CENTER}
					>
						<label
							label="Нет задач — добавь первую выше"
							class="obsidian-empty-label"
							valign={Gtk.Align.CENTER}
						/>
					</box>

					<scrolledwindow
						class="obsidian-todo-scroll"
						visible={hasTodos}
						height_request={170}
						min_content_height={170}
						max_content_height={170}
						hscrollbar_policy={Gtk.PolicyType.NEVER}
						vscrollbar_policy={Gtk.PolicyType.AUTOMATIC}
					>
						<box orientation={Gtk.Orientation.VERTICAL} spacing={5}>
							<For each={obsidianTodos} id={(t: ObsidianTodo) => t.id}>
								{(todo: ObsidianTodo) => {
									const [isDone, setIsDone] = createState(todo.done);
									return (
										<box
											class={createMemo(
												() => `obsidian-todo-row ${isDone() ? "done" : ""}`,
											)}
											spacing={10}
											valign={Gtk.Align.CENTER}
										>
											<button
												class="obsidian-todo-toggle"
												focusable={false}
												cursor={pointerCursor}
												hexpand={true}
												onClicked={() => {
													const next = !isDone();
													setIsDone(next);
													setLocalDoneDelta((prev) => ({
														...prev,
														[todo.id]: next,
													}));
													toggleObsidianTodo(todo, false);
													entryRef?.grab_focus();
												}}
											>
												<box
													spacing={10}
													valign={Gtk.Align.CENTER}
													hexpand={true}
												>
													<box
														class={createMemo(
															() =>
																`obsidian-checkbox ${isDone() ? "checked" : ""}`,
														)}
														width_request={18}
														height_request={18}
														halign={Gtk.Align.START}
														valign={Gtk.Align.CENTER}
													>
														<image
															icon_name="object-select-symbolic"
															pixel_size={12}
															class={createMemo(
																() =>
																	`obsidian-check-icon ${isDone() ? "visible" : ""}`,
															)}
															halign={Gtk.Align.CENTER}
															valign={Gtk.Align.CENTER}
														/>
													</box>
													<label
														label={todo.text}
														class="obsidian-todo-text"
														halign={Gtk.Align.START}
														hexpand={true}
														xalign={0}
														wrap={true}
														wrap_mode={Pango.WrapMode.WORD_CHAR}
														lines={2}
														ellipsize={Pango.EllipsizeMode.END}
													/>
													<label
														label={todo.sourceLabel}
														class="obsidian-todo-source"
													/>
												</box>
											</button>
											<button
												class="obsidian-todo-del"
												focusable={false}
												cursor={pointerCursor}
												onClicked={() => {
													deleteObsidianTodo(todo);
													entryRef?.grab_focus();
												}}
											>
												<image
													icon_name="window-close-symbolic"
													pixel_size={12}
												/>
											</button>
										</box>
									);
								}}
							</For>
						</box>
					</scrolledwindow>
				</box>

				{/* Recent Notes */}
				<box
					orientation={Gtk.Orientation.VERTICAL}
					spacing={8}
					visible={hasNotes}
				>
					<label
						label="Недавние заметки"
						class="obsidian-section-title"
						halign={Gtk.Align.START}
					/>
					<box
						orientation={Gtk.Orientation.VERTICAL}
						spacing={4}
						class="obsidian-notes-list"
					>
						<For each={obsidianRecentNotes} id={(n: ObsidianNote) => n.relPath}>
							{(note: ObsidianNote) => (
								<button
									class="obsidian-note-row"
									focusable={false}
									cursor={pointerCursor}
									onClicked={() => {
										openNoteInObsidian(note.relPath);
										closeModal("obsidian");
									}}
								>
									<box spacing={10} valign={Gtk.Align.CENTER} hexpand={true}>
										<image
											icon_name="text-x-generic-symbolic"
											pixel_size={14}
											class="obsidian-note-icon"
										/>
										<label
											label={note.title}
											class="obsidian-note-title"
											halign={Gtk.Align.START}
											hexpand={true}
											xalign={0}
											ellipsize={Pango.EllipsizeMode.END}
										/>
										<label label={note.folder} class="obsidian-note-folder" />
									</box>
								</button>
							)}
						</For>
					</box>
				</box>
			</box>
		</window>
	);
}
