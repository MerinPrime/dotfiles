import { Gtk, Gdk } from "ags/gtk4";
import { createMemo, For, createEffect } from "gnim";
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
		for (let i = 0; i < 6; i++) {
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

// 1. Fast leading edge: ~190ms, cubic-bezier(0.22, 1, 0.36, 1)
const easeLeading = cubicBezier(0.22, 1, 0.36, 1);
// 2. Delayed trailing edge: ~310ms, cubic-bezier(0.4, 0, 0.2, 1)
const easeTrailing = cubicBezier(0.4, 0, 0.2, 1);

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
	let daRef: Gtk.DrawingArea | null = null;

	const DURATION_LEAD = 190; // ms
	const DELAY_TRAIL = 40; // ms
	const DURATION_TRAIL = 310; // ms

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

				if (tLead >= 1 && tTrail >= 1) {
					currentLeft = targetLeft;
					currentRight = targetRight;
					isAnimating = false;
					if (tickId !== null) {
						da.remove_tick_callback(tickId);
						tickId = null;
					}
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
		const curWs = activeWorkspace();
		const _allWs = workspaces();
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

		// Pill background: rgba($accent-active, 0.15)
		cr.setSourceRGBA(1.0, 93 / 255, 98 / 255, 0.15);
		drawPill(cr, currentLeft, currentY, w, currentH, 8);
		cr.fill();

		// Pill border: rgba($accent-active, 0.30)
		cr.setSourceRGBA(1.0, 93 / 255, 98 / 255, 0.3);
		cr.setLineWidth(1.0);
		drawPill(
			cr,
			currentLeft + 0.5,
			currentY + 0.5,
			w - 1.0,
			currentH - 1.0,
			7.5,
		);
		cr.stroke();
	});

	daRef = da;

	const buttonsBox = (
		<box
			name="workspaces"
			class="workspaces-box"
			onRealize={() => {
				GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
					requestPositionUpdate(activeWorkspace());
					return GLib.SOURCE_REMOVE;
				});
			}}
		>
			<box class="regular-workspaces">
				<For each={workspaces} id={(id: number) => id}>
					{(wsId: number) => {
						const wsClass = createMemo(() =>
							activeWorkspace() === wsId ? "active" : "",
						);
						return (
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
