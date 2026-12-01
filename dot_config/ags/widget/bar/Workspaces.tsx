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
// 3. Workspace slot enter/exit curves
const easeWsEnter = cubicBezier(0.22, 1.0, 0.36, 1.0);
const easeWsExit = cubicBezier(0.4, 0.0, 0.2, 1.0);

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

	const WS_ENTER_DURATION = 280; // ms
	const WS_EXIT_DURATION = 280; // ms
	const DURATION_LEAD = 240; // ms
	const DELAY_TRAIL = 20; // ms
	const DURATION_TRAIL = 250; // ms (total: 270ms)

	type WsPhase = "entering" | "shown" | "exiting";

	interface WsAnimEntry {
		phase: () => WsPhase;
		setPhase: (p: WsPhase) => void;
		sw: Gtk.ScrolledWindow | null;
		innerBox: Gtk.Box | null;
		currentWidth: number;
		naturalWidth: number;
		widthTickId: number | null;
		enterTimer: number | null;
		initial: boolean;
	}

	function applySlotState(entry: WsAnimEntry, w: number, natW: number) {
		const sw = entry.sw;
		if (!sw) return;
		const rounded = Math.max(0, Math.round(w));
		sw.set_size_request(rounded, -1);
		sw.set_min_content_width(rounded);
		sw.set_max_content_width(rounded);

		// Keep the workspace button horizontally centered inside the expanding/collapsing slot
		const hadj = sw.get_hadjustment();
		if (hadj) {
			hadj.set_value(Math.max(0, (natW - rounded) / 2));
		}

		// Sync opacity directly with slot progress so it stays clearly visible while shrinking/growing
		if (entry.innerBox) {
			const ratio = natW > 0 ? Math.min(1, Math.max(0, w / natW)) : 1;
			entry.innerBox.set_opacity(Math.pow(ratio, 1.15));
		}
	}

	function measureSlotWidth(entry: WsAnimEntry): number {
		if (entry.innerBox) {
			const [, nat] = entry.innerBox.measure(Gtk.Orientation.HORIZONTAL, -1);
			if (nat > 0) {
				entry.naturalWidth = nat;
				return nat;
			}
		}
		return entry.naturalWidth > 0 ? entry.naturalWidth : 28;
	}

	function stopWidthTick(entry: WsAnimEntry) {
		if (entry.widthTickId !== null && entry.sw) {
			entry.sw.remove_tick_callback(entry.widthTickId);
			entry.widthTickId = null;
		}
	}

	function animateSlotWidth(
		id: number,
		entry: WsAnimEntry,
		targetWidth: number,
		durationMs: number,
		easing: (t: number) => number,
		onDone?: () => void,
	) {
		stopWidthTick(entry);
		const sw = entry.sw;
		if (!sw) {
			entry.currentWidth = targetWidth;
			onDone?.();
			return;
		}

		const natW = measureSlotWidth(entry);
		const startWidth = entry.currentWidth;
		if (Math.abs(targetWidth - startWidth) < 0.5) {
			entry.currentWidth = targetWidth;
			applySlotState(entry, targetWidth, natW);
			onDone?.();
			return;
		}

		const t0 = GLib.get_monotonic_time() / 1000;
		requestLayoutTrack(durationMs + 80);

		entry.widthTickId = sw.add_tick_callback(() => {
			if (wsEntries.get(id) !== entry) {
				entry.widthTickId = null;
				return GLib.SOURCE_REMOVE;
			}
			const elapsed = GLib.get_monotonic_time() / 1000 - t0;
			const t = Math.min(1, Math.max(0, elapsed / durationMs));
			const p = easing(t);
			entry.currentWidth = startWidth + (targetWidth - startWidth) * p;
			applySlotState(entry, entry.currentWidth, natW);

			if (t >= 1) {
				entry.currentWidth = targetWidth;
				applySlotState(entry, targetWidth, natW);
				entry.widthTickId = null;
				onDone?.();
				return GLib.SOURCE_REMOVE;
			}
			return GLib.SOURCE_CONTINUE;
		});
	}

	const initialWorkspaces = [...workspaces()];
	const wsEntries = new Map<number, WsAnimEntry>();
	for (const id of initialWorkspaces) {
		const [phase, setPhase] = createState<WsPhase>("shown");
		wsEntries.set(id, {
			phase,
			setPhase,
			sw: null,
			innerBox: null,
			currentWidth: 28,
			naturalWidth: 28,
			widthTickId: null,
			enterTimer: null,
			initial: true,
		});
	}
	let currentRenderedList = [...initialWorkspaces];
	const [renderedWorkspaces, setRenderedWorkspaces] =
		createState<number[]>(initialWorkspaces);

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
	let layoutTrackUntil = 0;
	let initialized = false;
	let tickId: number | null = null;

	function ensureTickRunning(da: Gtk.DrawingArea) {
		if (tickId !== null) return;
		tickId = da.add_tick_callback(() => {
			const now = GLib.get_monotonic_time() / 1000;

			// Keep target bounds synced with the active button while layout/revealers move
			const activeBtn = buttonMap.get(activeWorkspace());
			if (activeBtn) {
				const [ok, bounds] = activeBtn.compute_bounds(da);
				if (
					ok &&
					bounds &&
					bounds.get_width() > 0 &&
					bounds.get_height() > 0
				) {
					targetLeft = bounds.get_x();
					targetRight = bounds.get_x() + bounds.get_width();
					targetY = bounds.get_y();
					targetH = bounds.get_height();
				}
			}

			if (isAnimating) {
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

				if (elapsed >= DELAY_TRAIL + DURATION_TRAIL) {
					currentLeft = targetLeft;
					currentRight = targetRight;
					isAnimating = false;
				}
			} else {
				currentLeft = targetLeft;
				currentRight = targetRight;
				currentY = targetY;
				currentH = targetH;
			}

			da.queue_draw();

			if (!isAnimating && now >= layoutTrackUntil) {
				tickId = null;
				return GLib.SOURCE_REMOVE;
			}

			return GLib.SOURCE_CONTINUE;
		});
	}

	function requestLayoutTrack(durationMs: number) {
		const until = GLib.get_monotonic_time() / 1000 + durationMs;
		if (until > layoutTrackUntil) layoutTrackUntil = until;
		if (daRef && initialized) {
			ensureTickRunning(daRef);
		}
	}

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

		ensureTickRunning(da);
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
			GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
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
		const target = workspaces();
		const targetSet = new Set(target);
		let listChanged = false;

		for (const id of target) {
			const existing = wsEntries.get(id);
			if (existing) {
				if (existing.phase() === "exiting") {
					existing.setPhase("shown");
					const natW = measureSlotWidth(existing);
					animateSlotWidth(id, existing, natW, WS_ENTER_DURATION, easeWsEnter);
				}
			} else {
				const [phase, setPhase] = createState<WsPhase>("entering");
				const entry: WsAnimEntry = {
					phase,
					setPhase,
					sw: null,
					innerBox: null,
					currentWidth: 0,
					naturalWidth: 28,
					widthTickId: null,
					enterTimer: null,
					initial: false,
				};
				wsEntries.set(id, entry);
				currentRenderedList.push(id);
				listChanged = true;
			}
		}

		for (const id of [...currentRenderedList]) {
			if (!targetSet.has(id)) {
				const entry = wsEntries.get(id);
				if (entry && entry.phase() !== "exiting") {
					if (entry.enterTimer !== null) {
						GLib.source_remove(entry.enterTimer);
						entry.enterTimer = null;
					}
					entry.setPhase("exiting");
					animateSlotWidth(id, entry, 0, WS_EXIT_DURATION, easeWsExit, () => {
						if (wsEntries.get(id) !== entry) return;
						wsEntries.delete(id);
						buttonMap.delete(id);
						currentRenderedList = currentRenderedList.filter((x) => x !== id);
						setRenderedWorkspaces([...currentRenderedList]);
						requestLayoutTrack(80);
					});
				}
			}
		}

		if (listChanged) {
			currentRenderedList.sort((a, b) => a - b);
			setRenderedWorkspaces([...currentRenderedList]);
			requestLayoutTrack(WS_ENTER_DURATION + 100);
		}
	});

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
				GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
					requestPositionUpdate(activeWorkspace());
					return GLib.SOURCE_REMOVE;
				});
			}}
		>
			<box class="regular-workspaces">
				<For each={renderedWorkspaces} id={(id: number) => id}>
					{(wsId: number) => {
						const entry = wsEntries.get(wsId);
						const phase = entry ? entry.phase : () => "shown" as WsPhase;
						const innerClass = createMemo(() => `ws-item-inner ${phase()}`);
						const wsClass = createMemo(() =>
							activeWorkspace() === wsId ? "active" : "",
						);
						return (
							<scrolledwindow
								class="ws-slot"
								hscrollbar_policy={Gtk.PolicyType.EXTERNAL}
								vscrollbar_policy={Gtk.PolicyType.NEVER}
								propagate_natural_width={false}
								propagate_natural_height={true}
								kinetic_scrolling={false}
								focusable={false}
								valign={Gtk.Align.CENTER}
								$={(sw: Gtk.ScrolledWindow) => {
									if (!entry) return;
									entry.sw = sw;
									const natW = measureSlotWidth(entry);
									if (entry.initial) {
										entry.currentWidth = natW;
										applySlotState(entry, natW, natW);
									} else {
										entry.currentWidth = 0;
										applySlotState(entry, 0, natW);
									}
								}}
								onRealize={(sw: Gtk.ScrolledWindow) => {
									if (!entry) return;
									entry.sw = sw;
									const natW = measureSlotWidth(entry);
									if (entry.initial) {
										entry.currentWidth = natW;
										applySlotState(entry, natW, natW);
									} else if (entry.phase() === "entering") {
										entry.currentWidth = 0;
										applySlotState(entry, 0, natW);
										if (entry.enterTimer !== null) {
											GLib.source_remove(entry.enterTimer);
										}
										entry.enterTimer = GLib.timeout_add(
											GLib.PRIORITY_DEFAULT,
											16,
											() => {
												entry.enterTimer = null;
												if (
													wsEntries.get(wsId) === entry &&
													entry.phase() === "entering"
												) {
													const targetW = measureSlotWidth(entry);
													entry.setPhase("shown");
													animateSlotWidth(
														wsId,
														entry,
														targetW,
														WS_ENTER_DURATION,
														easeWsEnter,
													);
												}
												return GLib.SOURCE_REMOVE;
											},
										);
									}
								}}
							>
								<box
									class={innerClass}
									halign={Gtk.Align.CENTER}
									valign={Gtk.Align.CENTER}
									$={(box: Gtk.Box) => {
										if (entry) entry.innerBox = box;
									}}
								>
									<button
										class={wsClass}
										cursor={pointerCursor}
										onClicked={() => focusWorkspace(wsId)}
										onRealize={(self: Gtk.Button) => {
											buttonMap.set(wsId, self);
											if (activeWorkspace() === wsId) {
												GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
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
								</box>
							</scrolledwindow>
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
