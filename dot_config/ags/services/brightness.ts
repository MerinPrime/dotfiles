import { execAsync } from "ags/process";
import { createState } from "gnim";

const busByConnector = new Map<string, string>();
let allBuses: string[] = [];
let defaultBus = "2";
let initialized = false;

const [brightness, setBrightnessState] = createState<number>(1.0); // 0 to 1
export { brightness };

let pendingVal: number | null = null;
let debounceTimer: any = null;
let inFlight = false;

async function detectBuses(): Promise<void> {
	const found: string[] = [];
	try {
		const out = await execAsync(["ddcutil", "detect", "--brief"]);
		let currentBus = "";
		for (const rawLine of out.split("\n")) {
			const line = rawLine.trim();
			const busMatch = line.match(/I2C bus:\s+\/dev\/i2c-(\d+)/);
			if (busMatch) {
				currentBus = busMatch[1];
				if (!found.includes(currentBus)) {
					found.push(currentBus);
				}
			}
			const connMatch = line.match(/DRM connector:\s+card\d+-(.+)/);
			if (connMatch && currentBus) {
				const conn = connMatch[1].trim();
				busByConnector.set(conn, currentBus);
				if (conn.startsWith("DP-")) {
					defaultBus = currentBus;
				}
			}
		}
		if (found.length > 0) {
			allBuses = found;
		}
	} catch (e) {
		console.error("ddcutil detect failed:", e);
	}
}

export function getBusForConnector(connector?: string | null): string {
	if (connector && busByConnector.has(connector)) {
		return busByConnector.get(connector)!;
	}
	return defaultBus;
}

export async function refreshBrightness(connector?: string | null): Promise<void> {
	const bus = getBusForConnector(connector);
	try {
		const out = await execAsync([
			"ddcutil",
			"--bus",
			bus,
			"getvcp",
			"10",
			"--brief",
			"--noverify",
			"--sleep-multiplier",
			".05",
		]);
		// Output format: "VCP 10 C 100 100"
		const parts = out.trim().split(/\s+/);
		const cur = parseInt(parts[3], 10);
		const max = parseInt(parts[4], 10) || 100;
		if (!Number.isNaN(cur) && max > 0) {
			setBrightnessState(Math.max(0, Math.min(1, cur / max)));
		}
	} catch (e) {
		console.error("ddcutil getvcp failed:", e);
	}
}

async function flushPending(): Promise<void> {
	if (inFlight || pendingVal === null) return;
	inFlight = true;
	const targetPct = pendingVal;
	const buses = allBuses.length > 0 ? allBuses : [defaultBus];
	pendingVal = null;

	try {
		await Promise.all(
			buses.map((bus) =>
				execAsync([
					"ddcutil",
					"--bus",
					bus,
					"setvcp",
					"10",
					String(targetPct),
					"--noverify",
					"--sleep-multiplier",
					".05",
				]).catch((e) => {
					console.error(`ddcutil setvcp failed on bus ${bus}:`, e);
				}),
			),
		);
	} finally {
		inFlight = false;
		if (pendingVal !== null) {
			void flushPending();
		}
	}
}

export function setBrightness(
	normValue: number,
	_connector?: string | null,
): void {
	const clamped = Math.max(0, Math.min(1, normValue));
	const pct = Math.round(clamped * 100);
	setBrightnessState(clamped);

	pendingVal = pct;

	if (debounceTimer) {
		clearTimeout(debounceTimer);
	}
	debounceTimer = setTimeout(() => {
		debounceTimer = null;
		void flushPending();
	}, 45);
}

export function initBrightnessService(connector?: string | null): void {
	if (initialized) return;
	initialized = true;
	void (async () => {
		await detectBuses();
		await refreshBrightness(connector);
	})();
}
