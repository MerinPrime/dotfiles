import { Gtk, Gdk } from "ags/gtk4";
import { createMemo, createState, For, createEffect } from "gnim";
import cairo from "cairo";
import GLib from "gi://GLib?version=2.0";
import {
	workspaces,
	activeWorkspace,
	focusWorkspace,
	isMessagingSpecialOpen,
	toggleMessagingSpecial,
} from "../../services/hyprland";

// --- Cubic Bezier Evaluation ---
function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number) {
	return function (t: number): number {
		let u = t;
		for (let i = 0; i < 8; i++) {
			const curX =
				3 * (1 - u) * (1 - u) * u * p1x +
				3 * (1 - u) * u * u * p2x +
				u * u * u;
			const dx =
				3 * (1 - u) * (1 - u) * p1x +
				6 * (1 - u) * u * (p2x - p1x) +
				3 * u * u * (1 - p2x);
			if (Math.abs(dx) < 1e-6) break;
			u -= (curX - t) / dx;
			u = Math.max(0, Math.min(1, u));
		}
		return (
			3 * (1 - u) * (1 - u) * u * p1y +
			3 * (1 - u) * u * u * p2y +
			u * u * u
		);
	};
}

// 1. Fast leading edge: launches quickly and glides smoothly into destination
const easeLeading = cubicBezier(0.18, 0.9, 0.25, 1.0);
// 2. Trailing edge: slight 20ms lag, then accelerates rapidly and catches up with subtle jelly settle
const easeTrailing = cubicBezier(0.35, 0.0, 0.15, 1.04);

function drawPill(
	cr: any,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	if (w <= 0 || h <= 0) return;
	const degrees = Math.PI / 180.0;
	const radius = Math.min(r, Math.min(w / 2, h / 2));

	cr.newSubPath();
	cr.arc(x + w - radius, y + radius, radius, -90 * degrees, 0 * degrees);
	cr.arc(x + w - radius, y + h - radius, radius, 0 * degrees, 90 * degrees);
	cr.arc(x + radius, y + h - radius, radius, 90 * degrees, 180 * degrees);
	cr.arc(x + radius, y + radius, radius, 180 * degrees, 270 * degrees);
	cr.closePath();
}

export default function Workspaces() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	const specialClass = createMemo(() =>
		isMessagingSpecialOpen() ? "special-ws active" : "special-ws",
	);

	const buttonMap = new Map<number, Gtk.Button>();
	const revealerMap = new Map<number, Gtk.Revealer>();
	const leaveTimers = new Map<number, number>();
	const [renderedWs, setRenderedWs] = createState<number[]>(workspaces());
	let hasMounted = false;
	let daRef: Gtk.DrawingArea | null = null;

	const DURATION_LEAD = 240; // ms
	const DELAY_TRAIL = 20; // ms
	const DURATION_TRAIL = 250; // ms (total: 270ms)

	let currentLeft = 0;
	let currentRight = 0;
	let currentY = 0;
	let currentH = 0;

	let startLeft = 0;
	let startRight = 0;
	let targetLeft = 0;
	let targetRight = 0;
	let targetY = 0;
	let targetH = 0;

	let isMovingRight = true;
	let isAnimating = false;
	let startTime = 0;
	let initialized = false;
	let tickId: number | null = null;

	function startAnimation(
		tLeft: number,
		tRight: number,
		tY: number,
		tH: number,
		da: Gtk.DrawingArea,
	) {
		if (tRight - tLeft <= 0 || tH <= 0) return;

		if (!initialized || currentH <= 0) {
			currentLeft = tLeft;
			currentRight = tRight;
			currentY = tY;
			currentH = tH;
			targetLeft = tLeft;
			targetRight = tRight;
			targetY = tY;
			targetH = tH;
			initialized = true;
			da.queue_draw();
			return;
		}

		if (
			Math.abs(tLeft - targetLeft) < 0.5 &&
			Math.abs(tRight - targetRight) < 0.5 &&
			!isAnimating
		) {
			return;
		}

		startLeft = currentLeft;
		startRight = currentRight;
		targetLeft = tLeft;
		targetRight = tRight;
		targetY = tY;
		targetH = tH;

		isMovingRight = targetLeft > startLeft;
		startTime = GLib.get_monotonic_time() / 1000;
		isAnimating = true;

		if (tickId === null) {
			tickId = da.add_tick_callback(() => {
				const now = GLib.get_monotonic_time() / 1000;
				const elapsed = now - startTime;

				const tLead = Math.min(1, Math.max(0, elapsed / DURATION_LEAD));
				const pLead = easeLeading(tLead);

				const tTrail = Math.min(
					1,
					Math.max(0, (elapsed - DELAY_TRAIL) / DURATION_TRAIL),
				);
				const pTrail = easeTrailing(tTrail);

				if (isMovingRight) {
					currentRight = startRight + (targetRight - startRight) * pLead;
					currentLeft = startLeft + (targetLeft - startLeft) * pTrail;
				} else {
					currentLeft = startLeft + (targetLeft - startLeft) * pLead;
					currentRight = startRight + (targetRight - startRight) * pTrail;
				}

				currentY = targetY;
				currentH = targetH;

				da.queue_draw();

				const totalTime = DELAY_TRAIL + DURATION_TRAIL;
				if (elapsed >= totalTime) {
					currentLeft = targetLeft;
					currentRight = targetRight;
					isAnimating = false;
					if (tickId !== null) {
						da.remove_tick_callback(tickId);
						tickId = null;
					}
					da.queue_draw();
					return GLib.SOURCE_REMOVE;
				}

				return GLib.SOURCE_CONTINUE;
			});
		}
	}

	function updateTargetPosition(wsId: number, da: Gtk.DrawingArea) {
		const btn = buttonMap.get(wsId);
		if (!btn) {
			GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
				if (daRef) updateTargetPosition(wsId, daRef);
				return GLib.SOURCE_REMOVE;
			});
			return;
		}

		const [ok, bounds] = btn.compute_bounds(da);
		if (ok && bounds && bounds.get_width() > 0 && bounds.get_height() > 0) {
			const x = bounds.get_x();
			const y = bounds.get_y();
			const w = bounds.get_width();
			const h = bounds.get_height();
			startAnimation(x, x + w, y, h, da);
		} else {
			GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
				if (daRef) updateTargetPosition(wsId, daRef);
				return GLib.SOURCE_REMOVE;
			});
		}
	}

	function requestPositionUpdate(wsId: number) {
		if (!daRef) return;
		updateTargetPosition(wsId, daRef);
	}

	createEffect(() => {
		const targetList = workspaces();
		const targetSet = new Set(targetList);
		const currentRendered = renderedWs.peek();

		// Cancel leave timers for workspaces that came back
		for (const id of targetList) {
			const timer = leaveTimers.get(id);
			if (timer !== undefined) {
				GLib.source_remove(timer);
				leaveTimers.delete(id);
			}
			const rev = revealerMap.get(id);
			const btn = buttonMap.get(id);
			if (btn) btn.remove_css_class("leaving");
			if (rev && !rev.get_reveal_child()) {
				rev.set_reveal_child(true);
			}
		}

		// Schedule animated removal for workspaces that disappeared
		for (const id of currentRendered) {
			if (!targetSet.has(id) && !leaveTimers.has(id)) {
				const rev = revealerMap.get(id);
				const btn = buttonMap.get(id);
				if (btn) btn.add_css_class("leaving");
				if (rev) rev.set_reveal_child(false);

				const tid = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 320, () => {
					leaveTimers.delete(id);
					if (!new Set(workspaces()).has(id)) {
						buttonMap.delete(id);
						revealerMap.delete(id);
						setRenderedWs((prev) => prev.filter((x) => x !== id));
						GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
							requestPositionUpdate(activeWorkspace());
							return GLib.SOURCE_REMOVE;
						});
					}
					return GLib.SOURCE_REMOVE;
				});
				leaveTimers.set(id, tid);
			}
		}

		// Merge new workspaces while keeping leaving ones until their collapse finishes
		const merged = Array.from(new Set([...currentRendered, ...targetList])).sort(
			(a, b) => a - b,
		);
		if (
			merged.length !== currentRendered.length ||
			merged.some((v, i) => v !== currentRendered[i])
		) {
			setRenderedWs(merged);
		}

		const curWs = activeWorkspace();
		requestPositionUpdate(curWs);
	});

	const da = new Gtk.DrawingArea({
		hexpand: true,
		vexpand: true,
		can_target: false,
	});

	da.set_draw_func((_area, cr, _width, _height) => {
		if (!initialized || currentH <= 0) {
			const curWs = activeWorkspace();
			const btn = buttonMap.get(curWs);
			if (btn) {
				const [ok, bounds] = btn.compute_bounds(da);
				if (ok && bounds && bounds.get_width() > 0 && bounds.get_height() > 0) {
					currentLeft = bounds.get_x();
					currentRight = bounds.get_x() + bounds.get_width();
					currentY = bounds.get_y();
					currentH = bounds.get_height();
					targetLeft = currentLeft;
					targetRight = currentRight;
					targetY = currentY;
					targetH = currentH;
					initialized = true;
				}
			}
		}

		const w = currentRight - currentLeft;
		if (w <= 0 || currentH <= 0) return;

		// Subtle vertical squash & stretch: when elongated horizontally, slightly compress height
		const targetW = targetRight - targetLeft;
		const stretch = Math.max(0, w - targetW);
		const heightShrink = Math.min(2.5, stretch * 0.04);
		const drawY = currentY + heightShrink / 2;
		const drawH = currentH - heightShrink;

		// Pure sleek pill background without border: rgba($accent-active, 0.16)
		cr.setSourceRGBA(1.0, 93 / 255, 98 / 255, 0.16);
		drawPill(cr, currentLeft, drawY, w, drawH, 8);
		cr.fill();
	});

	daRef = da;

	const buttonsBox = (
		<box
			name="workspaces"
			class="workspaces-box"
			onRealize={() => {
				hasMounted = true;
				GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
					requestPositionUpdate(activeWorkspace());
					return GLib.SOURCE_REMOVE;
				});
			}}
		>
			<box class="regular-workspaces">
				<For each={renderedWs} id={(id: number) => id}>
					{(wsId: number) => {
						const wsClass = createMemo(() =>
							activeWorkspace() === wsId ? "active" : "",
						);
						const startRevealed = !hasMounted;
						return (
							<revealer
								transitionType={Gtk.RevealerTransitionType.SLIDE_LEFT}
								transitionDuration={300}
								revealChild={startRevealed}
								onRealize={(rev: Gtk.Revealer) => {
									revealerMap.set(wsId, rev);
									if (!startRevealed) {
										GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
											if (!leaveTimers.has(wsId)) {
												rev.set_reveal_child(true);
											}
											return GLib.SOURCE_REMOVE;
										});
									}
								}}
							>
								<button
									class={wsClass}
									cursor={pointerCursor}
									onClicked={() => focusWorkspace(wsId)}
									onRealize={(self: Gtk.Button) => {
										buttonMap.set(wsId, self);
										if (activeWorkspace() === wsId) {
											GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
												requestPositionUpdate(wsId);
												return GLib.SOURCE_REMOVE;
											});
										}
									}}
								>
									<label
										label={String(wsId)}
										halign={Gtk.Align.CENTER}
										valign={Gtk.Align.CENTER}
									/>
								</button>
							</revealer>
						);
					}}
				</For>
			</box>

			<button
				class={specialClass}
				cursor={pointerCursor}
				onClicked={toggleMessagingSpecial}
			>
				<label
					label="話"
					halign={Gtk.Align.CENTER}
					valign={Gtk.Align.CENTER}
				/>
			</button>
		</box>
	) as Gtk.Box;

	const overlay = new Gtk.Overlay();
	overlay.add_css_class("workspaces-overlay");
	overlay.set_child(da);
	overlay.add_overlay(buttonsBox);
	overlay.set_measure_overlay(buttonsBox, true);

	return overlay;
}
