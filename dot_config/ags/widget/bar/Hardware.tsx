import { Gtk } from "ags/gtk4";
import GLib from "gi://GLib";
import { createEffect, createMemo, createState } from "gnim";
import { cpuInfo, gpuInfo, hardwarePoll } from "../../services/hardware";
import ProgressCircle from "./ProgressCircle";

interface HardwarePillProps {
	load: () => number; // 0 to 1
	temp: () => number;
	name: () => string;
	icon: string;
	color: string;
	bgColor?: string;
	className: string;
}

function HardwarePill({
	load,
	temp,
	name,
	icon,
	color,
	bgColor = "rgba(255, 255, 255, 0.08)",
	className,
}: HardwarePillProps) {
	const [hovered, setHovered] = createState(false);
	const [displayLoad, setDisplayLoad] = createState(load() || 0);

	let enterTimer: any = null;
	let leaveTimer: any = null;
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
		if (leaveTimer) {
			clearTimeout(leaveTimer);
			leaveTimer = null;
		}
		if (!hovered() && !enterTimer) {
			enterTimer = setTimeout(() => {
				setHovered(true);
				enterTimer = null;
			}, 180);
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
			<ProgressCircle
				progress={displayLoad}
				icon={icon}
				size={34}
				strokeWidth={2}
				color={color}
				bgColor={bgColor}
				className={`${className}-circle`}
			/>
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

	return (
		<box class="hardware-standalone" valign={Gtk.Align.CENTER}>
			<HardwarePill
				load={cpuLoad}
				temp={cpuTemp}
				name={cpuName}
				icon=""
				color="#C44356"
				bgColor="rgba(255, 255, 255, 0.08)"
				className="cpu"
			/>
			<HardwarePill
				load={gpuLoad}
				temp={gpuTemp}
				name={gpuName}
				icon={"\u{F08AE}"}
				color="#8C4656"
				bgColor="rgba(255, 255, 255, 0.08)"
				className="gpu"
			/>
		</box>
	);
}
