import { Gtk } from "ags/gtk4";
import { createMemo } from "gnim";
import { cpuInfo, gpuInfo, hardwarePoll } from "../../services/hardware";
import ProgressCircle from "./ProgressCircle";

export default function Hardware() {
	// Initialize hardware metrics polling
	hardwarePoll();

	const cpuLoad = createMemo(() => cpuInfo().usage);
	const cpuTooltip = createMemo(() => {
		const info = cpuInfo();
		const pct = Math.round(info.usage * 100);
		return `${info.name}\nНагрузка: ${pct}%\nТемпература: ${info.temp}°C`;
	});

	const gpuLoad = createMemo(() => gpuInfo().usage);
	const gpuTooltip = createMemo(() => {
		const info = gpuInfo();
		const pct = Math.round(info.usage * 100);
		return `${info.name}\nНагрузка: ${pct}%\nТемпература: ${info.temp}°C`;
	});

	return (
		<box class="hardware-standalone" valign={Gtk.Align.CENTER}>
			{/* CPU Item */}
			<box
				class="hw-item cpu-item"
				valign={Gtk.Align.CENTER}
				tooltipText={cpuTooltip}
			>
				<ProgressCircle
					progress={cpuLoad}
					icon="󰍛"
					size={30}
					strokeWidth={2.8}
					color="#ff3c5c"
					bgColor="rgba(255, 255, 255, 0.14)"
					className="cpu-circle"
				/>
			</box>

			{/* GPU Item */}
			<box
				class="hw-item gpu-item"
				valign={Gtk.Align.CENTER}
				tooltipText={gpuTooltip}
			>
				<ProgressCircle
					progress={gpuLoad}
					icon="󱤓"
					size={30}
					strokeWidth={2.8}
					color="#4cc38a"
					bgColor="rgba(255, 255, 255, 0.14)"
					className="gpu-circle"
				/>
			</box>
		</box>
	);
}
