import { readFileAsync } from "ags/file";
import { createPoll } from "ags/time";

export const temperature = createPoll("?°C ", 2500, async () => {
	try {
		const raw = await readFileAsync("/sys/class/hwmon/hwmon1/temp1_input");
		const tempC = Math.round(parseInt(raw.trim(), 10) / 1000);
		return `${tempC}°C `;
	} catch {
		return "";
	}
});
