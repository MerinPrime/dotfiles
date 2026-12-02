import { Gdk, Gtk } from "ags/gtk4";
import GLib from "gi://GLib?version=2.0";
import Pango from "gi://Pango?version=1.0";
import { createEffect, createMemo, For } from "gnim";
import {
	activateNotification,
	dismissAllPopups,
	dismissNotification,
	invokeAction,
	isNotifPillExpanded,
	isNotifSwapping,
	notifExpireProgress,
	notifications,
	type PopupNotification,
	runNotifTransition,
	setNotifAnchor,
	setNotifPillHovered,
} from "../../services/notifications";

interface InlineAction {
	id: string;
	label: string;
}

const COMPACT_TEXT_MAX_W = 340;
const EXPANDED_TEXT_MAX_W = 640;

export default function NotificationPill() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const hasNotifications = createMemo(() => notifications().length > 0);
	let cachedTop: PopupNotification | null = null;
	const topNotif = createMemo(() => {
		const current = notifications()[0] ?? null;
		if (current) cachedTop = current;
		return current ?? cachedTop;
	});
	const extraCount = createMemo(() => Math.max(0, notifications().length - 1));

	const iconSource = createMemo(() => {
		const n = topNotif()?.notif;
		if (!n) return "preferences-desktop-notification-symbolic";
		return n.image || n.app_icon || "preferences-desktop-notification-symbolic";
	});

	const isFileIcon = createMemo(() => {
		const src = iconSource();
		return (
			typeof src === "string" && (src.startsWith("/") || src.startsWith("file://"))
		);
	});

	const summaryText = createMemo(() => {
		const n = topNotif()?.notif;
		return (n?.summary || n?.app_name || "Notification")
			.replace(/\s+/g, " ")
			.trim();
	});

	const bodyText = createMemo(() => {
		const n = topNotif()?.notif;
		return (n?.body || "").replace(/\s+/g, " ").trim();
	});

	const inlineActions = createMemo<InlineAction[]>(() => {
		const n = topNotif()?.notif;
		if (!n) return [];
		const raw = n.get_actions?.() || [];
		return raw
			.filter((a: any) => a.id !== "default")
			.map((a: any) => ({ id: String(a.id), label: String(a.label) }));
	});

	const showInlineActions = createMemo(
		() => isNotifPillExpanded() && inlineActions().length > 0,
	);

	const pillClass = createMemo(
		() =>
			`notif-pill-box ${hasNotifications() ? "shown" : ""} ${isNotifPillExpanded() ? "open" : ""}`,
	);
	const innerClass = createMemo(
		() => `notif-pill-inner ${isNotifSwapping() ? "swapping" : ""}`,
	);

	let viewportRef: Gtk.ScrolledWindow | null = null;
	let expireCanvasRef: Gtk.DrawingArea | null = null;
	let summaryRef: Gtk.Label | null = null;
	let bodyRef: Gtk.Label | null = null;
	let currentW = 0;
	let targetW = 0;
	let animStartW = 0;
	let animStartUs = 0;
	let widthTickId: number | null = null;
	let widthMeasureIdleId: number | null = null;
	let wasShown = false;

	function applyViewportWidth(w: number) {
		if (!viewportRef) return;
		const rounded = Math.max(24, Math.round(w));
		viewportRef.set_size_request(rounded, -1);
		viewportRef.set_min_content_width(rounded);
		viewportRef.set_max_content_width(rounded);
	}

	function measureDesiredWidth(expanded: boolean): number {
		let fullW = 0;
		if (summaryRef) {
			const [, nat] = summaryRef.get_preferred_size();
			fullW += nat.width;
		}
		if (bodyRef && bodyText().length > 0) {
			const [, nat] = bodyRef.get_preferred_size();
			fullW += 6 + nat.width;
		}
		const cappedFull = Math.min(EXPANDED_TEXT_MAX_W, Math.max(40, fullW + 4));
		return expanded ? cappedFull : Math.min(cappedFull, COMPACT_TEXT_MAX_W);
	}

	function animateViewportWidth(nextW: number, immediate: boolean) {
		targetW = nextW;
		if (!viewportRef || immediate || currentW <= 0) {
			if (widthTickId !== null && viewportRef) {
				viewportRef.remove_tick_callback(widthTickId);
				widthTickId = null;
			}
			currentW = nextW;
			applyViewportWidth(nextW);
			return;
		}
		if (Math.abs(targetW - currentW) < 0.75) {
			if (widthTickId !== null && viewportRef) {
				viewportRef.remove_tick_callback(widthTickId);
				widthTickId = null;
			}
			currentW = targetW;
			applyViewportWidth(targetW);
			return;
		}

		animStartW = currentW;
		animStartUs = GLib.get_monotonic_time();
		if (widthTickId !== null) return;

		const DURATION_US = 250_000; // Matches Gtk.Revealer 250ms ease-out in Hardware.tsx
		widthTickId = viewportRef.add_tick_callback(() => {
			const elapsedUs = Math.max(0, GLib.get_monotonic_time() - animStartUs);
			const t = Math.min(1, elapsedUs / DURATION_US);
			const eased = 1 - Math.pow(1 - t, 3);
			currentW = animStartW + (targetW - animStartW) * eased;
			applyViewportWidth(currentW);

			if (t >= 1) {
				currentW = targetW;
				applyViewportWidth(targetW);
				widthTickId = null;
				return GLib.SOURCE_REMOVE;
			}
			return GLib.SOURCE_CONTINUE;
		});
	}

	function scheduleWidthSync(immediate: boolean) {
		if (widthMeasureIdleId !== null) {
			GLib.source_remove(widthMeasureIdleId);
			widthMeasureIdleId = null;
		}
		widthMeasureIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
			widthMeasureIdleId = null;
			if (!hasNotifications()) return GLib.SOURCE_REMOVE;
			const nextW = measureDesiredWidth(isNotifPillExpanded());
			animateViewportWidth(nextW, immediate);
			return GLib.SOURCE_REMOVE;
		});
	}

	return (
		<revealer
			reveal_child={hasNotifications}
			transition_type={Gtk.RevealerTransitionType.SLIDE_LEFT}
			transition_duration={280}
			valign={Gtk.Align.CENTER}
		>
			<box
				class={pillClass}
				cursor={pointerCursor}
				valign={Gtk.Align.CENTER}
				can_target={true}
				onRealize={(self: Gtk.Box) => {
					const syncAnchor = () => {
						try {
							const root = self.get_root() as Gtk.Window | null;
							if (!root) return;
							const [ok, bounds] = self.compute_bounds(root);
							if (ok && bounds) {
								const surface = root.get_surface();
								const display = root.get_display();
								const mon = surface
									? display?.get_monitor_at_surface(surface)
									: null;
								const monW = mon?.get_geometry().width || root.get_width() || 1920;
								const rightEdge = bounds.get_x() + bounds.get_width();
								const rightMargin = Math.max(24, Math.round(monW - rightEdge));
								setNotifAnchor(rightMargin, mon?.get_connector() ?? null);
							}
						} catch {}
					};

					const motion = new Gtk.EventControllerMotion();
					motion.connect("enter", () => {
						syncAnchor();
						setNotifPillHovered(true);
					});
					motion.connect("motion", () => {
						setNotifPillHovered(true);
					});
					motion.connect("leave", () => setNotifPillHovered(false));
					self.add_controller(motion);

					const click = new Gtk.GestureClick({ button: 0 });
					click.connect("pressed", () => {
						const btn = click.get_current_button();
						const top = notifications()[0];
						if (btn === Gdk.BUTTON_SECONDARY && top) {
							runNotifTransition(() => dismissNotification(top.id));
						} else if (btn === Gdk.BUTTON_MIDDLE) {
							runNotifTransition(() => dismissAllPopups(), true);
						} else if (btn === Gdk.BUTTON_PRIMARY && top) {
							runNotifTransition(() => activateNotification(top.id));
						}
					});
					self.add_controller(click);

					createEffect(() => {
						const shown = hasNotifications();
						summaryText();
						bodyText();
						isNotifPillExpanded();

						if (!shown) {
							wasShown = false;
							GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
								if (!hasNotifications()) {
									cachedTop = null;
									currentW = 0;
								}
								return GLib.SOURCE_REMOVE;
							});
							return;
						}

						const immediate = !wasShown;
						wasShown = true;
						scheduleWidthSync(immediate);
					});
				}}
			>
				<box class={innerClass} spacing={8} valign={Gtk.Align.CENTER}>
					<revealer
						transition_type={Gtk.RevealerTransitionType.SLIDE_LEFT}
						transition_duration={250}
						reveal_child={showInlineActions}
						valign={Gtk.Align.CENTER}
					>
						<box
							class="notif-inline-actions"
							spacing={4}
							valign={Gtk.Align.CENTER}
						>
							<For each={inlineActions} id={(act: InlineAction) => act.id}>
								{(act: InlineAction) => (
									<button
										class="notif-mini-btn"
										focusable={false}
										cursor={pointerCursor}
										valign={Gtk.Align.CENTER}
										onClicked={() => {
											const top = notifications()[0];
											if (top) {
												runNotifTransition(() => invokeAction(top.id, act.id));
											}
										}}
									>
										<label label={act.label} />
									</button>
								)}
							</For>
						</box>
					</revealer>
					<image
						file={createMemo(() =>
							isFileIcon() ? iconSource().replace("file://", "") : "",
						)}
						pixel_size={16}
						class="notif-pill-img"
						visible={isFileIcon}
						valign={Gtk.Align.CENTER}
					/>
					<image
						icon_name={createMemo(() =>
							isFileIcon()
								? "preferences-desktop-notification-symbolic"
								: iconSource(),
						)}
						pixel_size={15}
						class="notif-pill-icon"
						visible={createMemo(() => !isFileIcon())}
						valign={Gtk.Align.CENTER}
					/>
					<scrolledwindow
						class="notif-text-viewport"
						hscrollbar_policy={Gtk.PolicyType.NEVER}
						vscrollbar_policy={Gtk.PolicyType.NEVER}
						propagate_natural_width={false}
						kinetic_scrolling={false}
						focusable={false}
						can_target={false}
						valign={Gtk.Align.CENTER}
						$={(sw: Gtk.ScrolledWindow) => {
							viewportRef = sw;
						}}
					>
						<box spacing={6} valign={Gtk.Align.CENTER} can_target={false}>
							<label
								label={summaryText}
								class="notif-pill-summary"
								single_line_mode={true}
								ellipsize={Pango.EllipsizeMode.END}
								valign={Gtk.Align.CENTER}
								$={(lbl: Gtk.Label) => {
									summaryRef = lbl;
								}}
							/>
							<label
								label={createMemo(() => `·  ${bodyText()}`)}
								class="notif-pill-body"
								visible={createMemo(() => bodyText().length > 0)}
								single_line_mode={true}
								ellipsize={Pango.EllipsizeMode.END}
								valign={Gtk.Align.CENTER}
								$={(lbl: Gtk.Label) => {
									bodyRef = lbl;
								}}
							/>
						</box>
					</scrolledwindow>
					<label
						label={createMemo(() => `+${extraCount()}`)}
						class="notif-pill-count"
						visible={createMemo(() => extraCount() > 0)}
						valign={Gtk.Align.CENTER}
					/>
					<drawingarea
						class="notif-expire-meter"
						contentWidth={3}
						contentHeight={14}
						valign={Gtk.Align.CENTER}
						can_target={false}
						$={(self: Gtk.DrawingArea) => {
							expireCanvasRef = self;
							self.set_draw_func((_area, cr: any, w: number, h: number) => {
								if (w <= 0 || h <= 0) return;
								const r = w / 2;

								const drawRoundedRect = (
									x: number,
									y: number,
									rw: number,
									rh: number,
									rad: number,
								) => {
									const crRad = Math.min(rad, rw / 2, rh / 2);
									cr.newPath();
									cr.arc(x + rw - crRad, y + crRad, crRad, -Math.PI / 2, 0);
									cr.arc(x + rw - crRad, y + rh - crRad, crRad, 0, Math.PI / 2);
									cr.arc(x + crRad, y + rh - crRad, crRad, Math.PI / 2, Math.PI);
									cr.arc(
										x + crRad,
										y + crRad,
										crRad,
										Math.PI,
										(3 * Math.PI) / 2,
									);
									cr.closePath();
								};

								cr.setSourceRGBA(1, 1, 1, 0.06);
								drawRoundedRect(0, 0, w, h, r);
								cr.fill();

								const clamped = Math.max(0, Math.min(1, notifExpireProgress()));
								const fillH = clamped * h;
								if (fillH > 0.35) {
									const fillY = h - fillH;
									cr.setSourceRGBA(180 / 255, 62 / 255, 78 / 255, 0.55);
									drawRoundedRect(0, fillY, w, fillH, r);
									cr.fill();
								}
							});

							createEffect(() => {
								notifExpireProgress();
								expireCanvasRef?.queue_draw();
							});
						}}
					/>
				</box>
			</box>
		</revealer>
	);
}
