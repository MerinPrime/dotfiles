import { Astal, Gdk, Gtk } from "ags/gtk4";
import app from "ags/gtk4/app";
import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import Pango from "gi://Pango?version=1.0";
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
	{ id: "todo", label: "Задача", placeholder: "Новая задача в 0. Черновик/Задачи.md..." },
	{ id: "daily", label: "Дневник", placeholder: "Запись с временем в сегодняшний дневник..." },
	{ id: "idea", label: "Идея", placeholder: "Быстрая идея в 0. Черновик/Идеи.md..." },
];

export default function ObsidianHub() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const [isOpen, setIsOpen] = createState(false);
	const [mode, setMode] = createState<CaptureMode>("todo");
	const [savedFlash, setSavedFlash] = createState(false);

	let entryRef: Gtk.Entry | null = null;
	let openTimer: number | null = null;
	let flashTimer: number | null = null;

	const activeCount = createMemo(
		() => obsidianTodos().filter((t) => !t.done).length,
	);
	const hasTodos = createMemo(() => obsidianTodos().length > 0);
	const hasNoTodos = createMemo(() => obsidianTodos().length === 0);
	const hasNotes = createMemo(() => obsidianRecentNotes().length > 0);

	const placeholderText = createMemo(
		() => MODES.find((m) => m.id === mode())?.placeholder ?? "Quick note...",
	);

	function submitCapture() {
		if (!entryRef) return;
		const txt = entryRef.get_text() ?? "";
		if (!txt.trim()) return;
		if (captureToObsidian(mode(), txt)) {
			entryRef.set_text("");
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
				self.connect("notify::visible", () => {
					if (openTimer !== null) {
						GLib.source_remove(openTimer);
						openTimer = null;
					}
					if (self.visible) {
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
						setIsOpen(false);
						openTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
							openTimer = null;
							setIsOpen(true);
							entryRef?.grab_focus();
							return GLib.SOURCE_REMOVE;
						});
					} else {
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
				width_request={490}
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
						<label label="diary" class="obsidian-vault-pill" />
						<label
							label="Сохранено"
							class={createMemo(() =>
								`obsidian-saved-pill ${savedFlash() ? "visible" : ""}`,
							)}
						/>
					</box>

					<button
						class="obsidian-open-btn"
						cursor={pointerCursor}
						tooltipText="Открыть вольт в Obsidian"
						onClicked={() => {
							openNoteInObsidian();
							closeModal("obsidian");
						}}
					>
						<box spacing={6} valign={Gtk.Align.CENTER}>
							<label label="Open" class="obsidian-open-label" />
							<image icon_name="go-next-symbolic" pixel_size={13} />
						</box>
					</button>
				</box>

				{/* Quick Capture Input + Mode Pills */}
				<box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
					<box
						class={createMemo(() =>
							`obsidian-input-box ${savedFlash() ? "saved" : ""}`,
						)}
						spacing={8}
						valign={Gtk.Align.CENTER}
					>
						<image
							icon_name="list-add-symbolic"
							pixel_size={15}
							class="obsidian-input-icon"
						/>
						<entry
							hexpand={true}
							placeholder_text={placeholderText}
							onRealize={(self) => {
								entryRef = self;
							}}
							onActivate={submitCapture}
						/>
						<button
							class="obsidian-submit-btn"
							cursor={pointerCursor}
							onClicked={submitCapture}
						>
							<label label="↵" />
						</button>
					</box>

					<box orientation={Gtk.Orientation.HORIZONTAL} spacing={6}>
						{MODES.map((m) => (
							<button
								class={createMemo(() =>
									`obsidian-mode-pill ${mode() === m.id ? "active" : ""}`,
								)}
								cursor={pointerCursor}
								onClicked={() => {
									setMode(m.id);
									entryRef?.grab_focus();
								}}
							>
								<label label={m.label} />
							</button>
						))}
						<box hexpand={true} />
						<label label="Tab — режим" class="obsidian-hint-text" />
					</box>
				</box>

				{/* Live To-Do Checklist */}
				<box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
					<box orientation={Gtk.Orientation.HORIZONTAL} valign={Gtk.Align.CENTER}>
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
						visible={hasNoTodos}
						halign={Gtk.Align.CENTER}
						valign={Gtk.Align.CENTER}
					>
						<label
							label="Нет задач — добавь первую выше"
							class="obsidian-empty-label"
						/>
					</box>

					<scrolledwindow
						class="obsidian-todo-scroll"
						visible={hasTodos}
						min_content_height={170}
						max_content_height={170}
						hscrollbar_policy={Gtk.PolicyType.NEVER}
						vscrollbar_policy={Gtk.PolicyType.AUTOMATIC}
					>
						<box orientation={Gtk.Orientation.VERTICAL} spacing={5}>
							<For each={obsidianTodos} id={(t: ObsidianTodo) => t.id}>
								{(todo: ObsidianTodo) => (
									<box
										class={`obsidian-todo-row ${todo.done ? "done" : ""}`}
										spacing={10}
										valign={Gtk.Align.CENTER}
									>
										<button
											class="obsidian-todo-toggle"
											cursor={pointerCursor}
											hexpand={true}
											onClicked={() => toggleObsidianTodo(todo)}
										>
											<box spacing={10} valign={Gtk.Align.CENTER} hexpand={true}>
												<box
													class={`obsidian-checkbox ${todo.done ? "checked" : ""}`}
													width_request={18}
													height_request={18}
													valign={Gtk.Align.CENTER}
												>
													{todo.done ? (
														<image
															icon_name="object-select-symbolic"
															pixel_size={12}
															hexpand={true}
															vexpand={true}
														/>
													) : null}
												</box>
												<label
													label={todo.text}
													class="obsidian-todo-text"
													halign={Gtk.Align.START}
													hexpand={true}
													xalign={0}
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
											cursor={pointerCursor}
											onClicked={() => deleteObsidianTodo(todo)}
										>
											<image icon_name="window-close-symbolic" pixel_size={12} />
										</button>
									</box>
								)}
							</For>
						</box>
					</scrolledwindow>
				</box>

				{/* Recent Notes */}
				<box orientation={Gtk.Orientation.VERTICAL} spacing={8} visible={hasNotes}>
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
