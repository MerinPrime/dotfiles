import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import Pango from "gi://Pango?version=1.0";
import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import { createEffect, createMemo, createState, For } from "gnim";
import { closeModal } from "../../services/modal";
import {
	createObsidianTodo,
	deleteObsidianTodo,
	type ObsidianTodo,
	obsidianTodos,
	refreshObsidianData,
	toggleObsidianTodo,
	updateObsidianTodo,
} from "../../services/obsidian";
import Backdrop from "../common/Backdrop";
import { SmoothScroller } from "../launcher/scroll";

export function ObsidianBackdrop() {
	return (
		<Backdrop
			name="obsidian-backdrop"
			targetModal="obsidian"
			className="ObsidianBackdrop"
		/>
	);
}

export default function ObsidianHub() {
	const [isOpen, setIsOpen] = createState(false);
	const [inputEmpty, setInputEmpty] = createState(true);
	const [isMultiline, setIsMultiline] = createState(false);
	const [localDoneDelta, setLocalDoneDelta] = createState<Record<string, boolean>>(
		{},
	);
	const [initialDoneIds, setInitialDoneIds] = createState<Set<string>>(
		new Set(),
	);
	const [editingId, setEditingId] = createState<string | null>(null);

	let mainTextViewRef: Gtk.TextView | null = null;
	let mainOverlayRef: Gtk.Overlay | null = null;
	const todoScroller = new SmoothScroller();
	let activeEditingCardRef: Gtk.Widget | null = null;
	let inputAnimTimer: number | null = null;
	let currentOverlayH = 0;
	let openTimer: number | null = null;
	let wasActive = false;

	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	const activeTodos = createMemo(() => {
		const doneSet = initialDoneIds();
		return obsidianTodos().filter((t) => !doneSet.has(t.id));
	});

	const doneTodos = createMemo(() => {
		const doneSet = initialDoneIds();
		return obsidianTodos().filter((t) => doneSet.has(t.id));
	});

	const activeCount = createMemo(() => {
		const deltas = localDoneDelta();
		return obsidianTodos().filter((t) => !(deltas[t.id] ?? t.done)).length;
	});

	const hasAnyTodos = createMemo(() => obsidianTodos().length > 0);
	const hasActiveTodos = createMemo(() => activeTodos().length > 0);
	const hasDoneTodos = createMemo(() => doneTodos().length > 0);

	function getBufferText(tv: Gtk.TextView | null): string {
		if (!tv) return "";
		const buf = tv.get_buffer();
		const [start, end] = buf.get_bounds();
		return buf.get_text(start, end, false) ?? "";
	}

	function setBufferText(tv: Gtk.TextView | null, text: string): void {
		if (!tv) return;
		tv.get_buffer().set_text(text, -1);
	}

	function animateInputHeight(targetH: number) {
		if (!mainOverlayRef) return;
		if (currentOverlayH <= 0) {
			currentOverlayH = targetH;
			mainOverlayRef.height_request = -1;
			return;
		}
		if (Math.abs(targetH - currentOverlayH) < 2) {
			currentOverlayH = targetH;
			mainOverlayRef.height_request = -1;
			return;
		}
		if (inputAnimTimer !== null) {
			GLib.source_remove(inputAnimTimer);
			inputAnimTimer = null;
		}
		const startH = currentOverlayH;
		const startTime = GLib.get_monotonic_time();
		const durationUs = 130_000;

		inputAnimTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
			if (!mainOverlayRef) {
				inputAnimTimer = null;
				return GLib.SOURCE_REMOVE;
			}
			const elapsed = GLib.get_monotonic_time() - startTime;
			const t = Math.min(1, elapsed / durationUs);
			const eased = 1 - (1 - t) ** 3;
			currentOverlayH = Math.round(startH + (targetH - startH) * eased);
			mainOverlayRef.height_request = currentOverlayH;
			if (t >= 1) {
				currentOverlayH = targetH;
				mainOverlayRef.height_request = -1;
				inputAnimTimer = null;
				return GLib.SOURCE_REMOVE;
			}
			return GLib.SOURCE_CONTINUE;
		});
	}

	function syncInputHeight() {
		if (!mainTextViewRef) return;
		GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
			if (!mainTextViewRef) return GLib.SOURCE_REMOVE;
			const [, nat] = mainTextViewRef.get_preferred_size();
			const natH = nat?.height ?? 0;
			if (natH > 0) {
				animateInputHeight(natH);
			}
			return GLib.SOURCE_REMOVE;
		});
	}

	function submitCapture() {
		const txt = getBufferText(mainTextViewRef);
		if (!txt.trim()) return;
		if (createObsidianTodo(txt)) {
			setBufferText(mainTextViewRef, "");
			setInputEmpty(true);
			setIsMultiline(false);
			if (mainOverlayRef) mainOverlayRef.height_request = -1;
			syncInputHeight();
		}
	}

	const windowKeyController = new Gtk.EventControllerKey();
	windowKeyController.connect("key-pressed", (_ctrl, keyval) => {
		if (keyval === Gdk.KEY_Escape) {
			if (editingId() !== null) {
				setEditingId(null);
				mainTextViewRef?.grab_focus();
				return true;
			}
			closeModal("obsidian");
			return true;
		}
		return false;
	});

	function isDescendantOf(
		widget: Gtk.Widget | null,
		ancestor: Gtk.Widget | null,
	): boolean {
		if (!widget || !ancestor) return false;
		let cur: Gtk.Widget | null = widget;
		while (cur) {
			if (cur === ancestor) return true;
			cur = cur.get_parent();
		}
		return false;
	}

	function renderTodoRow(todo: ObsidianTodo) {
		const [isDone, setIsDone] = createState(todo.done);
		const isEditing = createMemo(() => editingId() === todo.id);
		const currentTodo = createMemo(
			() => obsidianTodos().find((t) => t.id === todo.id) ?? todo,
		);
		const hasBody = createMemo(() => Boolean(currentTodo().body?.trim()));
		const showDescArea = createMemo(() => isEditing() || hasBody());
		const [editBodyEmpty, setEditBodyEmpty] = createState(
			!todo.body?.trim(),
		);
		const showDescPlaceholder = createMemo(
			() => isEditing() && editBodyEmpty(),
		);

		let cardRef: Gtk.Box | null = null;
		let checkboxBtnRef: Gtk.Button | null = null;
		let delBtnRef: Gtk.Button | null = null;
		let titleEntryRef: Gtk.Entry | null = null;
		let bodyViewRef: Gtk.TextView | null = null;

		function syncEditorFields() {
			const latest = currentTodo();
			if (titleEntryRef && titleEntryRef.get_text() !== latest.text) {
				titleEntryRef.set_text(latest.text);
			}
			const bodyText = latest.body ?? "";
			if (bodyViewRef && getBufferText(bodyViewRef) !== bodyText) {
				setBufferText(bodyViewRef, bodyText);
			}
			setEditBodyEmpty(bodyText.length === 0);
		}

		function openEditor() {
			if (isEditing()) return;
			syncEditorFields();
			setEditingId(todo.id);
			GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
				if (isEditing() && titleEntryRef) {
					titleEntryRef.grab_focus();
					titleEntryRef.set_position(-1);
				}
				return GLib.SOURCE_REMOVE;
			});
		}

		function cancelEditor() {
			syncEditorFields();
			setEditingId(null);
			mainTextViewRef?.grab_focus();
		}

		function saveEditor() {
			const latest = currentTodo();
			const newTitle = titleEntryRef?.get_text() ?? latest.text;
			const newBody = bodyViewRef
				? getBufferText(bodyViewRef)
				: (latest.body ?? "");
			if (updateObsidianTodo(latest, newTitle, newBody)) {
				setEditingId(null);
				mainTextViewRef?.grab_focus();
			}
		}

		createEffect(() => {
			const editing = isEditing();
			if (editing) {
				activeEditingCardRef = cardRef;
			} else {
				if (activeEditingCardRef === cardRef) {
					activeEditingCardRef = null;
				}
				syncEditorFields();
			}
		});

		return (
			<box
				orientation={Gtk.Orientation.VERTICAL}
				class={createMemo(
					() =>
						`obsidian-todo-card ${isDone() ? "done" : ""} ${isEditing() ? "editing" : ""}`,
				)}
				cursor={createMemo(() => (isEditing() ? null : pointerCursor))}
				spacing={0}
				onRealize={(self) => {
					cardRef = self;
					const click = new Gtk.GestureClick();
					click.set_button(1);
					click.connect("released", (_g, _n, x, y) => {
						if (isEditing()) return;
						const target = cardRef?.pick(x, y, Gtk.PickFlags.DEFAULT) ?? null;
						if (
							isDescendantOf(target, checkboxBtnRef) ||
							isDescendantOf(target, delBtnRef)
						) {
							return;
						}
						openEditor();
					});
					self.add_controller(click);
				}}
			>
				<box
					class="obsidian-todo-row"
					spacing={10}
					valign={Gtk.Align.CENTER}
				>
					<button
						class="obsidian-checkbox-btn"
						focusable={false}
						cursor={pointerCursor}
						valign={Gtk.Align.CENTER}
						onRealize={(self) => {
							checkboxBtnRef = self;
						}}
						onClicked={() => {
							const next = !isDone();
							setIsDone(next);
							setLocalDoneDelta((prev) => ({
								...prev,
								[todo.id]: next,
							}));
							toggleObsidianTodo(currentTodo(), false);
							if (editingId() === null) mainTextViewRef?.grab_focus();
						}}
					>
						<box
							class={createMemo(
								() => `obsidian-checkbox ${isDone() ? "checked" : ""}`,
							)}
							width_request={18}
							height_request={18}
							halign={Gtk.Align.CENTER}
							valign={Gtk.Align.CENTER}
						>
							<image
								icon_name="object-select-symbolic"
								pixel_size={12}
								class={createMemo(
									() => `obsidian-check-icon ${isDone() ? "visible" : ""}`,
								)}
								halign={Gtk.Align.CENTER}
								valign={Gtk.Align.CENTER}
							/>
						</box>
					</button>

					<entry
						class={createMemo(
							() =>
								`obsidian-todo-title-entry ${isEditing() ? "editing" : ""} ${isDone() ? "done" : ""}`,
						)}
						text={todo.text}
						placeholder_text="Title"
						editable={isEditing}
						focusable={isEditing}
						can_target={isEditing}
						hexpand={true}
						valign={Gtk.Align.CENTER}
						onRealize={(self) => {
							titleEntryRef = self;
							self.set_text(currentTodo().text);
						}}
						onActivate={saveEditor}
					/>

					<label
						label={createMemo(() => currentTodo().sourceLabel)}
						class="obsidian-todo-source"
						valign={Gtk.Align.CENTER}
					/>

					<button
						class="obsidian-todo-del"
						focusable={false}
						cursor={pointerCursor}
						valign={Gtk.Align.CENTER}
						onRealize={(self) => {
							delBtnRef = self;
						}}
						onClicked={() => {
							if (editingId() === todo.id) setEditingId(null);
							deleteObsidianTodo(currentTodo());
							mainTextViewRef?.grab_focus();
						}}
					>
						<image icon_name="window-close-symbolic" pixel_size={12} />
					</button>
				</box>

				<revealer
					reveal_child={showDescArea}
					transition_type={Gtk.RevealerTransitionType.SLIDE_DOWN}
					transition_duration={180}
				>
					<box class="obsidian-desc-wrap" hexpand={true}>
						<overlay
							class={createMemo(
								() => `obsidian-desc-field ${isEditing() ? "editing" : ""}`,
							)}
							hexpand={true}
						>
							<Gtk.TextView
								class={createMemo(
									() => `obsidian-edit-body ${isEditing() ? "editing" : ""}`,
								)}
								wrap_mode={Gtk.WrapMode.WORD_CHAR}
								accepts_tab={false}
								editable={isEditing}
								cursor_visible={isEditing}
								focusable={isEditing}
								can_target={isEditing}
								hexpand={true}
								onRealize={(self: Gtk.TextView) => {
									bodyViewRef = self;
									const initialBody = currentTodo().body ?? "";
									self.get_buffer().set_text(initialBody, -1);
									setEditBodyEmpty(initialBody.length === 0);
									self.get_buffer().connect("changed", () => {
										setEditBodyEmpty(getBufferText(self).length === 0);
									});
									const ctrl = new Gtk.EventControllerKey();
									ctrl.connect("key-pressed", (_c, keyval, _kc, state) => {
										if (
											(keyval === Gdk.KEY_Return ||
												keyval === Gdk.KEY_KP_Enter) &&
											(state & Gdk.ModifierType.CONTROL_MASK) !== 0
										) {
											saveEditor();
											return true;
										}
										return false;
									});
									self.add_controller(ctrl);
								}}
							/>
							<label
								$type="overlay"
								label="Description"
								class="obsidian-edit-placeholder"
								halign={Gtk.Align.START}
								valign={Gtk.Align.START}
								can_target={false}
								visible={showDescPlaceholder}
							/>
						</overlay>
					</box>
				</revealer>

				<revealer
					reveal_child={isEditing}
					transition_type={Gtk.RevealerTransitionType.SLIDE_DOWN}
					transition_duration={180}
				>
					<box
						orientation={Gtk.Orientation.HORIZONTAL}
						class="obsidian-edit-actions"
						spacing={6}
						halign={Gtk.Align.END}
					>
						<button
							class="obsidian-edit-btn cancel"
							focusable={false}
							cursor={pointerCursor}
							onClicked={cancelEditor}
						>
							<label label="Cancel" />
						</button>
						<button
							class="obsidian-edit-btn save"
							focusable={false}
							cursor={pointerCursor}
							onClicked={saveEditor}
						>
							<label label="Save" />
						</button>
					</box>
				</revealer>
			</box>
		);
	}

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
				self.add_controller?.(windowKeyController);
				self.connect("notify::is-active", () => {
					if (self.is_active) {
						wasActive = true;
						if (editingId() === null && mainTextViewRef && !mainTextViewRef.has_focus) {
							mainTextViewRef.grab_focus();
						}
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
								Math.max(100, Math.round((monH - 428) / 2)),
							);
						} catch {}

						refreshObsidianData(true);
						const doneSnapshot = new Set(
							obsidianTodos()
								.filter((t) => t.done)
								.map((t) => t.id),
						);
						setInitialDoneIds(doneSnapshot);
						setLocalDoneDelta({});
						setEditingId(null);

						setBufferText(mainTextViewRef, "");
						setInputEmpty(true);
						setIsMultiline(false);
						if (inputAnimTimer !== null) {
							GLib.source_remove(inputAnimTimer);
							inputAnimTimer = null;
						}
						if (mainOverlayRef) mainOverlayRef.height_request = -1;
						currentOverlayH = 0;
						todoScroller.reset();

						setIsOpen(false);
						openTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
							openTimer = null;
							todoScroller.reset();
							setIsOpen(true);
							mainTextViewRef?.grab_focus();
							return GLib.SOURCE_REMOVE;
						});
					} else {
						wasActive = false;
						setEditingId(null);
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
				width_request={524}
				height_request={430}
				spacing={12}
				onRealize={(self) => {
					const click = new Gtk.GestureClick();
					click.set_button(1);
					click.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
					click.connect("pressed", (_g, _n, x, y) => {
						if (editingId() === null) return;
						const target = self.pick(x, y, Gtk.PickFlags.DEFAULT);
						if (!isDescendantOf(target, activeEditingCardRef)) {
							setEditingId(null);
							mainTextViewRef?.grab_focus();
						}
					});
					self.add_controller(click);
				}}
			>
				{/* Header */}
				<box orientation={Gtk.Orientation.HORIZONTAL} valign={Gtk.Align.CENTER}>
					<box spacing={8} valign={Gtk.Align.CENTER} hexpand={true}>
						<image
							icon_name="view-list-symbolic"
							pixel_size={16}
							class="obsidian-header-icon"
						/>
						<label label="Tasks" class="obsidian-title" />
						<label label="·  diary" class="obsidian-vault-sub" />
					</box>
					<label
						label={createMemo(() => `${activeCount()} active`)}
						class="obsidian-section-count"
					/>
				</box>

				{/* Multiline Task Input */}
				<box
					class="obsidian-input-box"
					spacing={10}
					valign={Gtk.Align.CENTER}
				>
					<image
						icon_name="list-add-symbolic"
						pixel_size={15}
						class="obsidian-input-icon"
						valign={createMemo(() =>
							isMultiline() ? Gtk.Align.START : Gtk.Align.CENTER,
						)}
						margin_top={createMemo(() => (isMultiline() ? 2 : 0))}
					/>
					<overlay
						hexpand={true}
						valign={Gtk.Align.CENTER}
						overflow={Gtk.Overflow.HIDDEN}
						onRealize={(self) => {
							mainOverlayRef = self;
						}}
					>
						<Gtk.TextView
							class="obsidian-input-textview"
							wrap_mode={Gtk.WrapMode.WORD_CHAR}
							accepts_tab={false}
							hexpand={true}
							valign={Gtk.Align.CENTER}
							onRealize={(self: Gtk.TextView) => {
								mainTextViewRef = self;
								const buf = self.get_buffer();
								buf.connect("changed", () => {
									const txt = getBufferText(self);
									setInputEmpty(txt.length === 0);
									setIsMultiline(txt.includes("\n"));
									syncInputHeight();
								});

								const keyCtrl = new Gtk.EventControllerKey();
								keyCtrl.connect("key-pressed", (_c, keyval, _kc, state) => {
									if (
										keyval === Gdk.KEY_Return ||
										keyval === Gdk.KEY_KP_Enter
									) {
										if ((state & Gdk.ModifierType.SHIFT_MASK) !== 0) {
											return false;
										}
										submitCapture();
										return true;
									}
									return false;
								});
								self.add_controller(keyCtrl);
							}}
						/>
						<label
							$type="overlay"
							label="New task…"
							class="obsidian-input-placeholder"
							halign={Gtk.Align.START}
							valign={Gtk.Align.CENTER}
							can_target={false}
							visible={inputEmpty}
						/>
					</overlay>
				</box>

				{/* Empty State */}
				<box
					class="obsidian-empty-box"
					height_request={308}
					visible={createMemo(() => !hasAnyTodos())}
					halign={Gtk.Align.CENTER}
					valign={Gtk.Align.CENTER}
				>
					<label
						label="No tasks — add one above"
						class="obsidian-empty-label"
						valign={Gtk.Align.CENTER}
					/>
				</box>

				{/* Tasks List */}
				<scrolledwindow
					class="obsidian-todo-scroll"
					visible={hasAnyTodos}
					focusable={false}
					height_request={308}
					min_content_height={308}
					max_content_height={308}
					hscrollbar_policy={Gtk.PolicyType.NEVER}
					vscrollbar_policy={Gtk.PolicyType.AUTOMATIC}
					kinetic_scrolling={false}
					onRealize={(self) => {
						todoScroller.setScrollWindow(self);
					}}
				>
					<box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
						<box
							orientation={Gtk.Orientation.VERTICAL}
							spacing={5}
							visible={hasActiveTodos}
						>
							<For each={activeTodos} id={(t: ObsidianTodo) => t.id}>
								{(todo: ObsidianTodo) => renderTodoRow(todo)}
							</For>
						</box>

						<box
							orientation={Gtk.Orientation.VERTICAL}
							spacing={6}
							visible={hasDoneTodos}
							class="obsidian-done-section"
						>
							<label
								label="Done"
								class="obsidian-section-title"
								halign={Gtk.Align.START}
							/>
							<box orientation={Gtk.Orientation.VERTICAL} spacing={5}>
								<For each={doneTodos} id={(t: ObsidianTodo) => t.id}>
									{(todo: ObsidianTodo) => renderTodoRow(todo)}
								</For>
							</box>
						</box>
					</box>
				</scrolledwindow>
			</box>
		</window>
	);
}
