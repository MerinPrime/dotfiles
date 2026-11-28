import { Gtk } from "ags/gtk4";
import GLib from "gi://GLib";
import { createEffect, createMemo, createState } from "gnim";
import { cpuInfo, gpuInfo, hardwarePoll } from "../../services/hardware";

interface HardwarePillProps {
	load: () => number; // 0 to 1
	temp: () => number;
	name: () => string;
	icon: string;
	color: string;
	className: string;
	panelHovered: () => boolean;
}

function HardwarePill({
	load,
	temp,
	name,
	icon,
	color,
	className,
	panelHovered,
}: HardwarePillProps) {
	const [hovered, setHovered] = createState(false);
	const [displayLoad, setDisplayLoad] = createState(load() || 0);

	let selfHovered = false;
	let enterTimer: any = null;
	let animSourceId: any = null;

	let currentVal = load() || 0;
	let lastTime = Date.now();

	// Smooth, organic framerate-independent physics smoothing
	createEffect(() => {
		load(); // Track reactive dependency

		if (animSourceId) return; // Already running smooth loop

		lastTime = Date.now();
		animSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
			const now = Date.now();
			const dt = Math.min(0.1, (now - lastTime) / 1000);
			lastTime = now;

			const target = Math.max(0, Math.min(1, load() || 0));
			const diff = target - currentVal;

			// If difference is tiny, snap to target and sleep
			if (Math.abs(diff) < 0.001) {
				currentVal = target;
				setDisplayLoad(currentVal);
				animSourceId = null;
				return GLib.SOURCE_REMOVE;
			}

			// Fluid exponential easing: speed 5.0 gives a natural, responsive glide
			currentVal += diff * (1 - Math.exp(-dt * 5.0));
			setDisplayLoad(currentVal);
			return GLib.SOURCE_CONTINUE;
		});
	});

	const motion = new Gtk.EventControllerMotion();
	motion.connect("enter", () => {
		selfHovered = true;
		if (!hovered() && !enterTimer) {
			enterTimer = setTimeout(() => {
				setHovered(true);
				enterTimer = null;
			}, 180);
		}
	});

	motion.connect("leave", () => {
		selfHovered = false;
		if (enterTimer) {
			clearTimeout(enterTimer);
			enterTimer = null;
		}
	});

	createEffect(() => {
		if (!panelHovered() && !selfHovered && hovered()) {
			setHovered(false);
		}
	});

	// Static target numbers: honest percent, no spinning numbers
	const statsText = createMemo(() => {
		const pct = Math.round((load() || 0) * 100);
		const t = temp();
		return `${pct}% ${t}°C`;
	});

	let revealerWidget: Gtk.Revealer | null = null;
	let boxWidget: Gtk.Box | null = null;

	return (
		<box
			class={`hw-pill-box ${className}`}
			valign={Gtk.Align.CENTER}
			onRealize={(self: Gtk.Box) => {
				boxWidget = self;
				self.add_controller(motion);
				createEffect(() => {
					if (hovered()) {
						self.add_css_class("hovered");
					} else {
						self.remove_css_class("hovered");
					}
				});
			}}
		>
			<box class="hw-pill-main" valign={Gtk.Align.CENTER}>
				<image
					class="hw-pill-icon"
					file={icon}
					pixelSize={14}
					valign={Gtk.Align.CENTER}
					halign={Gtk.Align.CENTER}
				/>
				<drawingarea
					class="hw-meter"
					contentWidth={3}
					contentHeight={14}
					valign={Gtk.Align.CENTER}
					onRealize={(self: Gtk.DrawingArea) => {
						let currentMeterVal = Math.max(0, Math.min(1, displayLoad() || 0));

						self.set_draw_func((_area, cr: any, w, h) => {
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
								cr.arc(x + crRad, y + crRad, crRad, Math.PI, (3 * Math.PI) / 2);
								cr.closePath();
							};

							// Subtle background track
							cr.setSourceRGBA(1, 1, 1, 0.06);
							drawRoundedRect(0, 0, w, h, r);
							cr.fill();

							// Bottom-up load fill
							const clamped = Math.max(0, Math.min(1, currentMeterVal));
							if (clamped > 0.005) {
								const fillH = Math.max(w, clamped * h);
								const fillY = h - fillH;
								const isHigh = clamped > 0.8;
								if (isHigh) {
									cr.setSourceRGBA(210 / 255, 72 / 255, 90 / 255, 0.62);
								} else {
									cr.setSourceRGBA(180 / 255, 62 / 255, 78 / 255, 0.45);
								}
								drawRoundedRect(0, fillY, w, fillH, r);
								cr.fill();
							}
						});

						createEffect(() => {
							currentMeterVal = Math.max(0, Math.min(1, displayLoad() || 0));
							self.queue_draw();
						});
					}}
				/>
			</box>
			<revealer
				transitionType={Gtk.RevealerTransitionType.SLIDE_RIGHT}
				transitionDuration={250}
				revealChild={false}
				onRealize={(self: Gtk.Revealer) => {
					revealerWidget = self;
					createEffect(() => {
						self.set_reveal_child(hovered());
					});
				}}
			>
				<label
					class="hw-pill-label"
					label={statsText}
					valign={Gtk.Align.CENTER}
				/>
			</revealer>
		</box>
	);
}

const ICONS_DIR = `${GLib.get_home_dir()}/.config/ags/assets/icons`;

export default function Hardware() {
	// Initialize polling
	hardwarePoll();

	const cpuLoad = createMemo(() => cpuInfo().usage);
	const cpuTemp = createMemo(() => cpuInfo().temp);
	const cpuName = createMemo(() => cpuInfo().name);

	const gpuLoad = createMemo(() => gpuInfo().usage);
	const gpuTemp = createMemo(() => gpuInfo().temp);
	const gpuName = createMemo(() => gpuInfo().name);

	const [panelHovered, setPanelHovered] = createState(false);
	let panelLeaveTimer: any = null;
	const panelMotion = new Gtk.EventControllerMotion();
	panelMotion.connect("enter", () => {
		if (panelLeaveTimer) {
			clearTimeout(panelLeaveTimer);
			panelLeaveTimer = null;
		}
		setPanelHovered(true);
	});
	panelMotion.connect("leave", () => {
		if (!panelLeaveTimer) {
			panelLeaveTimer = setTimeout(() => {
				setPanelHovered(false);
				panelLeaveTimer = null;
			}, 180);
		}
	});

	return (
		<box
			class="hardware-standalone"
			valign={Gtk.Align.CENTER}
			onRealize={(self: Gtk.Box) => {
				self.add_controller(panelMotion);
			}}
		>
			<HardwarePill
				load={cpuLoad}
				temp={cpuTemp}
				name={cpuName}
				icon={`${ICONS_DIR}/cpu.svg`}
				color="rgba(196, 67, 86, 0.55)"
				className="cpu"
				panelHovered={panelHovered}
			/>
			<HardwarePill
				load={gpuLoad}
				temp={gpuTemp}
				name={gpuName}
				icon={`${ICONS_DIR}/gpu.svg`}
				color="rgba(196, 67, 86, 0.55)"
				className="gpu"
				panelHovered={panelHovered}
			/>
		</box>
	);
}
