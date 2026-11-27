import Gio from "gi://Gio?version=2.0";
import GLib from "gi://GLib?version=2.0";
import { execAsync } from "ags/process";
import { createState } from "gnim";

export const VAULT_PATH = "/data/diary";
export const VAULT_NAME = "diary";

export type CaptureMode = "todo" | "daily" | "idea";

export interface ObsidianTodo {
	id: string;
	filePath: string;
	lineIndex: number;
	text: string;
	done: boolean;
	sourceLabel: string;
}

export interface ObsidianNote {
	title: string;
	folder: string;
	relPath: string;
	mtime: number;
}

const MONTHS_RU = [
	"Январь",
	"Февраль",
	"Март",
	"Апрель",
	"Май",
	"Июнь",
	"Июль",
	"Август",
	"Сентябрь",
	"Октябрь",
	"Ноябрь",
	"Декабрь",
];

const IGNORED_DIRS = new Set([
	".git",
	".obsidian",
	".copilot",
	".opencode",
	"90. Шаблоны",
	"99. Вложения",
]);

const [todos, setTodos] = createState<ObsidianTodo[]>([]);
const [recentNotes, setRecentNotes] = createState<ObsidianNote[]>([]);

export const obsidianTodos = todos;
export const obsidianRecentNotes = recentNotes;

function readTextFile(path: string): string | null {
	try {
		if (!GLib.file_test(path, GLib.FileTest.EXISTS)) return null;
		const [ok, bytes] = GLib.file_get_contents(path);
		if (!ok || !bytes) return null;
		return new TextDecoder().decode(bytes);
	} catch {
		return null;
	}
}

function writeTextFile(path: string, content: string): boolean {
	try {
		const dir = GLib.path_get_dirname(path);
		GLib.mkdir_with_parents(dir, 0o755);
		return GLib.file_set_contents(path, content);
	} catch (e) {
		console.error("Failed to write Obsidian file:", path, e);
		return false;
	}
}

export function getTodayDailyPath(): string {
	const now = new Date();
	const year = String(now.getFullYear());
	const monthIdx = now.getMonth();
	const mm = String(monthIdx + 1).padStart(2, "0");
	const dd = String(now.getDate()).padStart(2, "0");
	const monthFolder = `${mm} - ${MONTHS_RU[monthIdx]}`;
	return `${VAULT_PATH}/1. Дневник/${year}/${monthFolder}/${dd}.md`;
}

function ensureDailyNoteExists(dailyPath: string): string {
	const existing = readTextFile(dailyPath);
	if (existing !== null) return existing;

	const now = new Date();
	const isoDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
	const templatePath = `${VAULT_PATH}/90. Шаблоны/Шаблон дня.md`;
	const tpl = readTextFile(templatePath);
	const initial = tpl
		? tpl.replace(/\{\{date\}\}/g, isoDate)
		: `---\ndate: ${isoDate}\ntags:\n  - Daily\n---\n`;

	writeTextFile(dailyPath, initial);
	return initial;
}

export function refreshObsidianData(sortByDone = true): void {
	const foundTodos: ObsidianTodo[] = [];
	const todoSources: { path: string; label: string }[] = [
		{ path: `${VAULT_PATH}/0. Черновик/Задачи.md`, label: "Задачи" },
		{ path: `${VAULT_PATH}/0. Черновик/Inbox.md`, label: "Inbox" },
		{ path: getTodayDailyPath(), label: "Дневник" },
	];

	for (const src of todoSources) {
		const text = readTextFile(src.path);
		if (!text) continue;
		const lines = text.split("\n");
		for (let i = 0; i < lines.length; i++) {
			const m = lines[i].match(/^\s*-\s+\[([ xX])\]\s+(.+)$/);
			if (m) {
				foundTodos.push({
					id: `${src.path}:${i}`,
					filePath: src.path,
					lineIndex: i,
					done: m[1].toLowerCase() === "x",
					text: m[2].trim(),
					sourceLabel: src.label,
				});
			}
		}
	}

	// Uncompleted first on initial load; preserve row order during live toggle so CSS animations play smoothly
	if (sortByDone) {
		foundTodos.sort((a, b) => Number(a.done) - Number(b.done));
	} else {
		const prevOrder = new Map(todos().map((t, idx) => [t.id, idx]));
		foundTodos.sort((a, b) => {
			const ia = prevOrder.get(a.id);
			const ib = prevOrder.get(b.id);
			if (ia !== undefined && ib !== undefined) return ia - ib;
			return Number(a.done) - Number(b.done);
		});
	}
	setTodos(foundTodos);

	// Scan recent markdown notes
	const notes: ObsidianNote[] = [];
	function walk(dirPath: string, relDir: string) {
		try {
			const dir = Gio.File.new_for_path(dirPath);
			const enumerator = dir.enumerate_children(
				"standard::name,standard::type,time::modified",
				Gio.FileQueryInfoFlags.NONE,
				null,
			);
			let info: Gio.FileInfo | null;
			while ((info = enumerator.next_file(null)) !== null) {
				const name = info.get_name();
				const ftype = info.get_file_type();
				if (ftype === Gio.FileType.DIRECTORY) {
					if (!IGNORED_DIRS.has(name) && !name.startsWith(".")) {
						walk(`${dirPath}/${name}`, relDir ? `${relDir}/${name}` : name);
					}
				} else if (name.endsWith(".md")) {
					const mtime = info.get_modification_date_time()?.to_unix() ?? 0;
					const relPath = relDir ? `${relDir}/${name}` : name;
					notes.push({
						title: name.slice(0, -3),
						folder: relDir || "Корень",
						relPath,
						mtime,
					});
				}
			}
			enumerator.close(null);
		} catch {}
	}

	walk(VAULT_PATH, "");
	notes.sort((a, b) => b.mtime - a.mtime);
	setRecentNotes(notes.slice(0, 4));
}

export function captureToObsidian(mode: CaptureMode, rawText: string): boolean {
	const text = rawText.trim();
	if (!text) return false;

	if (mode === "todo") {
		const path = `${VAULT_PATH}/0. Черновик/Задачи.md`;
		const existing = readTextFile(path) ?? "# Задачи\n\n";
		const sep = existing.endsWith("\n") ? "" : "\n";
		const ok = writeTextFile(path, `${existing}${sep}- [ ] ${text}\n`);
		if (ok) refreshObsidianData();
		return ok;
	}

	if (mode === "daily") {
		const path = getTodayDailyPath();
		const existing = ensureDailyNoteExists(path);
		const now = new Date();
		const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
		const sep = existing.endsWith("\n") ? "" : "\n";
		const ok = writeTextFile(path, `${existing}${sep}- **${hhmm}** — ${text}\n`);
		if (ok) refreshObsidianData();
		return ok;
	}

	const path = `${VAULT_PATH}/0. Черновик/Идеи.md`;
	const existing = readTextFile(path) ?? "# Идеи\n\n";
	const sep = existing.endsWith("\n") ? "" : "\n";
	const ok = writeTextFile(path, `${existing}${sep}- ${text}\n`);
	if (ok) refreshObsidianData();
	return ok;
}

export function toggleObsidianTodo(todo: ObsidianTodo, refresh = true): void {
	const content = readTextFile(todo.filePath);
	if (content === null) return;
	const lines = content.split("\n");
	const line = lines[todo.lineIndex];
	if (!line) return;

	if (/^\s*-\s+\[\s\]/.test(line)) {
		lines[todo.lineIndex] = line.replace(/^(\s*-\s+\[)\s(\])/, "$1x$2");
	} else if (/^\s*-\s+\[[xX]\]/.test(line)) {
		lines[todo.lineIndex] = line.replace(/^(\s*-\s+\[)[xX](\])/, "$1 $2");
	}
	writeTextFile(todo.filePath, lines.join("\n"));
	if (refresh) refreshObsidianData(false);
}

export function deleteObsidianTodo(todo: ObsidianTodo): void {
	const content = readTextFile(todo.filePath);
	if (content === null) return;
	const lines = content.split("\n");
	if (todo.lineIndex < 0 || todo.lineIndex >= lines.length) return;
	lines.splice(todo.lineIndex, 1);
	writeTextFile(todo.filePath, lines.join("\n"));
	refreshObsidianData(false);
}

export function openNoteInObsidian(relPath?: string): void {
	const uri = relPath
		? `obsidian://open?vault=${encodeURIComponent(VAULT_NAME)}&file=${encodeURIComponent(relPath.replace(/\.md$/, ""))}`
		: `obsidian://open?vault=${encodeURIComponent(VAULT_NAME)}`;
	execAsync(["xdg-open", uri]).catch(() => {});
}
