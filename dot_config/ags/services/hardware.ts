import { readFileAsync } from "ags/file";
import { execAsync } from "ags/process";
import { createPoll } from "ags/time";
import { createState } from "gnim";

export interface CpuInfo {
	usage: number; // 0 to 1
	temp: number; // in deg C
	name: string;
	freq: string;
}

export interface GpuInfo {
	usage: number; // 0 to 1
	temp: number; // in deg C
	name: string;
}

const [cpuInfo, setCpuInfo] = createState<CpuInfo>({
	usage: 0,
	temp: 45,
	name: "AMD Ryzen 7 7700",
	freq: "5.39 GHz",
});

const [gpuInfo, setGpuInfo] = createState<GpuInfo>({
	usage: 0,
	temp: 40,
	name: "NVIDIA RTX 4070 SUPER",
});

export { cpuInfo, gpuInfo };

let lastIdle = 0;
let lastTotal = 0;

export const hardwarePoll = createPoll("", 1500, async () => {
	// 1. Read CPU usage from /proc/stat
	try {
		const statRaw = await readFileAsync("/proc/stat");
		const firstLine = statRaw.split("\n")[0];
		const parts = firstLine.trim().split(/\s+/).slice(1).map(Number);
		const idle = parts[3] + (parts[4] || 0);
		const total = parts.reduce((acc, v) => acc + v, 0);

		if (lastTotal > 0) {
			const idleDelta = idle - lastIdle;
			const totalDelta = total - lastTotal;
			if (totalDelta > 0) {
				const usage = Math.max(0, Math.min(1, 1 - idleDelta / totalDelta));
				let temp = 45;
				try {
					const tempRaw = await readFileAsync("/sys/class/hwmon/hwmon1/temp1_input");
					temp = Math.round(parseInt(tempRaw.trim(), 10) / 1000);
				} catch {}

				setCpuInfo({
					usage,
					temp,
					name: "AMD Ryzen 7 7700",
					freq: "5.39 GHz",
				});
			}
		}
		lastIdle = idle;
		lastTotal = total;
	} catch (e) {
		console.error("Error reading CPU stat:", e);
	}

	// 2. Read GPU usage and temperature from nvidia-smi
	try {
		const out = await execAsync([
			"nvidia-smi",
			"--query-gpu=utilization.gpu,temperature.gpu,name",
			"--format=csv,noheader,nounits",
		]);
		const [utilStr, tempStr, nameStr] = out.trim().split(",").map((s) => s.trim());
		const usage = Math.max(0, Math.min(1, (parseFloat(utilStr) || 0) / 100));
		const temp = Math.round(parseFloat(tempStr) || 0);
		const name = (nameStr || "NVIDIA RTX 4070 SUPER")
			.replace("NVIDIA GeForce ", "")
			.replace("NVIDIA ", "");

		setGpuInfo({
			usage,
			temp,
			name,
		});
	} catch (e) {
		// Ignore if nvidia-smi fails occasionally
	}

	return "";
});
