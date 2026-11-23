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
	className: string;
}

function HardwarePill({
	load,
	temp,
	name,
	icon,
	color,
	className,
}: HardwarePillProps) {
	const [hovered, setHovered] = createState(false);
	const [displayLoad, setDisplayLoad] = createState(load() || 0);

	let animSourceId: any = null;

	// Snappy cubic ease-out animation (450ms): glides smoothly to new value and settles
	createEffect(() => {
		const target = Math.max(0, Math.min(1, load() || 0));
		const start = displayLoad();

		if (animSourceId) {
			GLib.source_remove(animSourceId);
			animSourceId = null;
		}

		if (Math.abs(target - start) < 0.003) {
			setDisplayLoad(target);
			return;
		}

		const startTime = Date.now();
		const duration = 450; // 450ms smooth ease-out

		animSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
			const elapsed = Date.now() - startTime;
			const t = Math.min(1, elapsed / duration);
			// Cubic ease-out: starts fast, settles gently
			const ease = 1 - Math.pow(1 - t, 3);
			const current = start + (target - start) * ease;
			setDisplayLoad(current);

			if (t >= 1) {
				animSourceId = null;
				return GLib.SOURCE_REMOVE;
			}
			return GLib.SOURCE_CONTINUE;
		});
	});

	const motion = new Gtk.EventControllerMotion();
	motion.connect("enter", () => {
		setHovered(true);
	});
	motion.connect("leave", () => {
		setHovered(false);
	});

	// Use real target values for instant, stable text display without number-spinning
	const statsText = createMemo(() => {
		const pct = Math.round((load() || 0) * 100);
		const t = temp();
		return `${pct}% ${t}°C`;
	});

	return (
		<box
			class={`hw-pill-box ${className}`}
			valign={Gtk.Align.CENTER}
			onRealize={(self: Gtk.Box) => {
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
				size={30}
				strokeWidth={2}
				color={color}
				bgColor="transparent"
				className={`${className}-circle`}
			/>
			<revealer
				transitionType={Gtk.RevealerTransitionType.NONE}
				transitionDuration={0}
				revealChild={false}
				onRealize={(self: Gtk.Revealer) => {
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
				icon="󰍛"
				color="#b8354c"
				className="cpu"
			/>
			<HardwarePill
				load={gpuLoad}
				temp={gpuTemp}
				name={gpuName}
				icon="󱤓"
				color="#34825d"
				className="gpu"
			/>
		</box>
	);
}
