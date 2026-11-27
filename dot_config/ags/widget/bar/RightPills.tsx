import { Gdk, Gtk } from "ags/gtk4";
import GLib from "gi://GLib";
import { createEffect, createState } from "gnim";
import {
	brightness,
	initBrightnessService,
	setBrightness,
} from "../../services/brightness";
import { toggleVpn, vpnStatus } from "../../services/vpn";
import ProgressCircle from "./ProgressCircle";

function VpnPill() {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);

	return (
		<button
			class="right-pill-box vpn-pill-box"
			cursor={pointerCursor}
			valign={Gtk.Align.CENTER}
			tooltipText="VPN"
			onClicked={() => {
				void toggleVpn();
			}}
			onRealize={(self: Gtk.Button) => {
				createEffect(() => {
					if (vpnStatus() === "connected") {
						self.add_css_class("active");
					} else {
						self.remove_css_class("active");
					}
				});
			}}
		>
			<image
				icon_name="network-vpn-symbolic"
				pixel_size={15}
				class="right-pill-icon"
				valign={Gtk.Align.CENTER}
				halign={Gtk.Align.CENTER}
			/>
		</button>
	);
}

function BrightnessPill({ connector }: { connector: string | null }) {
	const pointerCursor = Gdk.Cursor.new_from_name("pointer", null);
	const [hovered, setHovered] = createState(false);
	const [displayRing, setDisplayRing] = createState(brightness());
	const [ringAlpha, setRingAlpha] = createState(0.55);

	let enterTimer: any = null;
	let leaveTimer: any = null;
	let animSourceId: any = null;
	let currentVal = brightness();
	let currentAlpha = 0.55;
	let lastTime = Date.now();
	let dragAreaRef: Gtk.DrawingArea | null = null;

	const startRingAnim = () => {
		if (animSourceId) return;
		lastTime = Date.now();
		animSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
			const now = Date.now();
			const dt = Math.min(0.1, (now - lastTime) / 1000);
			lastTime = now;

			const target = brightness();
			const targetAlpha = hovered() ? 1.0 : 0.55;
			const diff = target - currentVal;
			const alphaDiff = targetAlpha - currentAlpha;

			if (Math.abs(diff) < 0.002 && Math.abs(alphaDiff) < 0.005) {
				currentVal = target;
				currentAlpha = targetAlpha;
				setDisplayRing(currentVal);
				setRingAlpha(currentAlpha);
				animSourceId = null;
				return GLib.SOURCE_REMOVE;
			}

			const step = 1 - Math.exp(-dt * 10.0);
			currentVal += diff * step;
			currentAlpha += alphaDiff * step;
			setDisplayRing(currentVal);
			setRingAlpha(currentAlpha);
			return GLib.SOURCE_CONTINUE;
		});
	};

	createEffect(() => {
		hovered();
		brightness();
		startRingAnim();
	});

	const motion = new Gtk.EventControllerMotion();
	motion.connect("enter", () => {
		if (leaveTimer) {
			clearTimeout(leaveTimer);
			leaveTimer = null;
		}
		if (!hovered() && !enterTimer) {
			enterTimer = setTimeout(() => {
				setHovered(true);
				enterTimer = null;
			}, 120);
		}
	});

	motion.connect("leave", () => {
		if (enterTimer) {
			clearTimeout(enterTimer);
			enterTimer = null;
		}
		if (hovered() && !leaveTimer) {
			leaveTimer = setTimeout(() => {
				setHovered(false);
				leaveTimer = null;
			}, 180);
		}
	});

	const scrollController = new Gtk.EventControllerScroll({
		flags: Gtk.EventControllerScrollFlags.VERTICAL,
	});
	scrollController.connect("scroll", (_ctrl, _dx, dy) => {
		const step = dy < 0 ? 0.05 : -0.05;
		setBrightness(brightness() + step, connector);
		return true;
	});

	return (
		<box
			class="right-pill-box brightness-pill-box"
			valign={Gtk.Align.CENTER}
			onRealize={(self: Gtk.Box) => {
				self.add_controller(motion);
				self.add_controller(scrollController);
				createEffect(() => {
					if (hovered()) {
						self.add_css_class("hovered");
					} else {
						self.remove_css_class("hovered");
					}
				});
			}}
		>
			<revealer
				transitionType={Gtk.RevealerTransitionType.SLIDE_LEFT}
				transitionDuration={240}
				revealChild={false}
				onRealize={(self: Gtk.Revealer) => {
					createEffect(() => {
						self.set_reveal_child(hovered());
					});
				}}
			>
				<drawingarea
					class="brightness-slider-canvas"
					cursor={pointerCursor}
					contentWidth={72}
					contentHeight={24}
					valign={Gtk.Align.CENTER}
					onRealize={(self: Gtk.DrawingArea) => {
						dragAreaRef = self;

						const updateFromX = (x: number) => {
							const w = self.get_width();
							if (w <= 8) return;
							const pad = 4;
							const norm = (x - pad) / (w - pad * 2);
							setBrightness(norm, connector);
						};

						let dragStartX = 0;
						const drag = new Gtk.GestureDrag();
						drag.connect("drag-begin", (_g, startX) => {
							dragStartX = startX;
							updateFromX(startX);
						});
						drag.connect("drag-update", (_g, offsetX) => {
							updateFromX(dragStartX + offsetX);
						});
						self.add_controller(drag);

						self.set_draw_func((_area, cr: any, w: number, h: number) => {
							const pad = 4;
							const barH = 4;
							const r = barH / 2;
							const y = (h - barH) / 2;
							const trackW = Math.max(1, w - pad * 2);
							const val = Math.max(0, Math.min(1, brightness()));
							const fillW = Math.max(barH, trackW * val);

							const drawPill = (px: number, py: number, pw: number, ph: number, pr: number) => {
								cr.newSubPath();
								cr.arc(px + pw - pr, py + pr, pr, -Math.PI / 2, Math.PI / 2);
								cr.arc(px + pr, py + pr, pr, Math.PI / 2, (3 * Math.PI) / 2);
								cr.closePath();
							};

							// Track
							cr.setSourceRGBA(1, 1, 1, 0.08);
							drawPill(pad, y, trackW, barH, r);
							cr.fill();

							// Active fill with subtle crimson glow
							if (val > 0.005) {
								cr.setSourceRGBA(235 / 255, 78 / 255, 98 / 255, 0.24);
								drawPill(pad, y - 1, fillW, barH + 2, r + 1);
								cr.fill();

								cr.setSourceRGBA(235 / 255, 78 / 255, 98 / 255, 0.85);
								drawPill(pad, y, fillW, barH, r);
								cr.fill();
							}
						});

						createEffect(() => {
							brightness();
							if (dragAreaRef) dragAreaRef.queue_draw();
						});
					}}
				/>
			</revealer>
			<ProgressCircle
				progress={displayRing}
				icon="display-brightness-symbolic"
				size={34}
				iconSize={15}
				strokeWidth={2}
				color="rgba(235, 78, 98, 0.85)"
				bgColor="rgba(255, 255, 255, 0.06)"
				alpha={ringAlpha}
				minPip={0}
				showArc={() => displayRing() > 0.005}
				className="brightness"
			/>
		</box>
	);
}

export default function RightPills({
	gdkmonitor,
}: {
	gdkmonitor?: Gdk.Monitor;
}) {
	const connector = gdkmonitor?.get_connector?.() ?? null;
	initBrightnessService(connector);

	return (
		<box class="right-pills-standalone" valign={Gtk.Align.CENTER}>
			<VpnPill />
			<BrightnessPill connector={connector} />
		</box>
	);
}
