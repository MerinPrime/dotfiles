import Gio from "gi://Gio?version=2.0";
import GLib from "gi://GLib?version=2.0";
import { execAsync } from "ags/process";
import { createState } from "gnim";

export const VAULT_PATH = "/data/diary";
export const VAULT_NAME = "diary";
export const TASKS_ROOT = `${VAULT_PATH}/Задачи`;
export const TASKS_TODO_DIR = `${TASKS_ROOT}/Не сделано`;
export const TASKS_DONE_DIR = `${TASKS_ROOT}/Сделано`;
export const TASKS_ARCHIVE_DIR = `${TASKS_ROOT}/Архив`;

export type CaptureMode = "todo" | "daily" | "idea";

export interface ObsidianTodo {
	id: string;
	filePath: string;
	text: string;
	body: string;
	done: boolean;
	dateDir: string;
	sourceLabel: string;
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

const [todos, setTodos] = createState<ObsidianTodo[]>([]);

export const obsidianTodos = todos;

function ensureDir(dirPath: string): void {
	GLib.mkdir_with_parents(dirPath, 0o755);
}

export function ensureTasksStructure(): void {
	ensureDir(TASKS_TODO_DIR);
	ensureDir(TASKS_DONE_DIR);
	ensureDir(TASKS_ARCHIVE_DIR);
}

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
		ensureDir(GLib.path_get_dirname(path));
		return GLib.file_set_contents(path, content);
	} catch (e) {
		console.error("Failed to write Obsidian file:", path, e);
		return false;
	}
}

export function formatIsoDate(date = new Date()): string {
	const yyyy = String(date.getFullYear());
	const mm = String(date.getMonth() + 1).padStart(2, "0");
	const dd = String(date.getDate()).padStart(2, "0");
	return `${yyyy}-${mm}-${dd}`;
}

export function formatShortDate(isoDate: string): string {
	const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	if (!match) return isoDate;
	return `${match[3]}.${match[2]}`;
}

export function sanitizeTaskTitle(rawTitle: string): string {
	const cleaned = rawTitle
		.replace(/\//g, "-")
		.replace(/\0/g, "")
		.trim()
		.replace(/^\.+/, "")
		.trim();
	return cleaned || "Без названия";
}

function getUniqueMdPath(
	dirPath: string,
	baseTitle: string,
	excludePath?: string,
): string {
	const safeTitle = sanitizeTaskTitle(baseTitle);
	let candidate = `${dirPath}/${safeTitle}.md`;
	if (
		candidate === excludePath ||
		!GLib.file_test(candidate, GLib.FileTest.EXISTS)
	) {
		return candidate;
	}
	let index = 2;
	while (true) {
		candidate = `${dirPath}/${safeTitle} (${index}).md`;
		if (
			candidate === excludePath ||
			!GLib.file_test(candidate, GLib.FileTest.EXISTS)
		) {
			return candidate;
		}
		index++;
	}
}

function removeDirIfEmpty(dirPath: string): void {
	try {
		const dir = Gio.File.new_for_path(dirPath);
		const enumerator = dir.enumerate_children(
			"standard::name",
			Gio.FileQueryInfoFlags.NONE,
			null,
		);
		const hasChild = enumerator.next_file(null) !== null;
		enumerator.close(null);
		if (!hasChild) {
			dir.delete(null);
		}
	} catch {}
}

function moveTaskFile(srcPath: string, dstPath: string): boolean {
	try {
		ensureDir(GLib.path_get_dirname(dstPath));
		const src = Gio.File.new_for_path(srcPath);
		const dst = Gio.File.new_for_path(dstPath);
		const ok = src.move(dst, Gio.FileCopyFlags.OVERWRITE, null, null);
		if (ok) {
			removeDirIfEmpty(GLib.path_get_dirname(srcPath));
		}
		return ok;
	} catch (e) {
		console.error("Failed to move task file:", srcPath, "->", dstPath, e);
		return false;
	}
}

function scanTasksBucket(bucketDir: string, done: boolean): ObsidianTodo[] {
	const items: ObsidianTodo[] = [];
	if (!GLib.file_test(bucketDir, GLib.FileTest.IS_DIR)) return items;

	try {
		const root = Gio.File.new_for_path(bucketDir);
		const dateEnum = root.enumerate_children(
			"standard::name,standard::type",
			Gio.FileQueryInfoFlags.NONE,
			null,
		);
		let dateInfo: Gio.FileInfo | null;
		while ((dateInfo = dateEnum.next_file(null)) !== null) {
			if (dateInfo.get_file_type() !== Gio.FileType.DIRECTORY) continue;
			const dateDir = dateInfo.get_name();
			const datePath = `${bucketDir}/${dateDir}`;

			try {
				const folder = Gio.File.new_for_path(datePath);
				const fileEnum = folder.enumerate_children(
					"standard::name,standard::type",
					Gio.FileQueryInfoFlags.NONE,
					null,
				);
				let fileInfo: Gio.FileInfo | null;
				while ((fileInfo = fileEnum.next_file(null)) !== null) {
					if (fileInfo.get_file_type() !== Gio.FileType.REGULAR) continue;
					const fileName = fileInfo.get_name();
					if (!fileName.endsWith(".md")) continue;

					const filePath = `${datePath}/${fileName}`;
					const body = readTextFile(filePath) ?? "";
					items.push({
						id: filePath,
						filePath,
						text: fileName.slice(0, -3),
						body,
						done,
						dateDir,
						sourceLabel: formatShortDate(dateDir),
					});
				}
				fileEnum.close(null);
			} catch {}
		}
		dateEnum.close(null);
	} catch {}

	return items;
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

	const isoDate = formatIsoDate();
	const templatePath = `${VAULT_PATH}/90. Шаблоны/Шаблон дня.md`;
	const tpl = readTextFile(templatePath);
	const initial = tpl
		? tpl.replace(/\{\{date\}\}/g, isoDate)
		: `---\ndate: ${isoDate}\ntags:\n  - Daily\n---\n`;

	writeTextFile(dailyPath, initial);
	return initial;
}

export function refreshObsidianData(sortByDone = true): void {
	ensureTasksStructure();

	const foundTodos = [
		...scanTasksBucket(TASKS_TODO_DIR, false),
		...scanTasksBucket(TASKS_DONE_DIR, true),
	];

	// Uncompleted first on initial load; newest date first within each group
	if (sortByDone) {
		foundTodos.sort((a, b) => {
			if (a.done !== b.done) return Number(a.done) - Number(b.done);
			const dateCmp = b.dateDir.localeCompare(a.dateDir);
			if (dateCmp !== 0) return dateCmp;
			return a.text.localeCompare(b.text, "ru");
		});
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
}

export function createObsidianTodo(rawText: string): boolean {
	const normalized = rawText.replace(/\r\n/g, "\n");
	const lines = normalized.split("\n");
	const firstLine = lines[0]?.trim() ?? "";
	if (!firstLine) return false;

	ensureTasksStructure();
	const dateDir = formatIsoDate();
	const targetDir = `${TASKS_TODO_DIR}/${dateDir}`;
	const targetPath = getUniqueMdPath(targetDir, firstLine);
	const body = lines.slice(1).join("\n").replace(/^\n+/, "");

	const ok = writeTextFile(targetPath, body);
	if (ok) refreshObsidianData(true);
	return ok;
}

export function captureToObsidian(mode: CaptureMode, rawText: string): boolean {
	if (mode === "todo") {
		return createObsidianTodo(rawText);
	}

	const text = rawText.trim();
	if (!text) return false;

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
	const current = todos().find((t) => t.id === todo.id) ?? todo;
	const nextDone = !current.done;
	const targetBucket = nextDone ? TASKS_DONE_DIR : TASKS_TODO_DIR;
	const targetDateDir = nextDone ? formatIsoDate() : current.dateDir;
	const targetDir = `${targetBucket}/${targetDateDir}`;
	const targetPath = getUniqueMdPath(targetDir, current.text, current.filePath);

	if (!moveTaskFile(current.filePath, targetPath)) return;

	const newTitle = GLib.path_get_basename(targetPath).slice(0, -3);
	setTodos((prev) =>
		prev.map((t) =>
			t.id === current.id
				? {
						...t,
						filePath: targetPath,
						text: newTitle,
						done: nextDone,
						dateDir: targetDateDir,
						sourceLabel: formatShortDate(targetDateDir),
					}
				: t,
		),
	);

	if (refresh) refreshObsidianData(false);
}

export function updateObsidianTodo(
	todo: ObsidianTodo,
	rawTitle: string,
	newBody: string,
): boolean {
	const current = todos().find((t) => t.id === todo.id) ?? todo;
	const cleanTitle = sanitizeTaskTitle(rawTitle);
	const currentDir = GLib.path_get_dirname(current.filePath);
	const targetPath = getUniqueMdPath(currentDir, cleanTitle, current.filePath);

	if (targetPath !== current.filePath) {
		if (!moveTaskFile(current.filePath, targetPath)) return false;
	}

	if (!writeTextFile(targetPath, newBody)) return false;

	const finalTitle = GLib.path_get_basename(targetPath).slice(0, -3);
	setTodos((prev) =>
		prev.map((t) =>
			t.id === current.id
				? {
						...t,
						filePath: targetPath,
						text: finalTitle,
						body: newBody,
					}
				: t,
		),
	);
	return true;
}

export function deleteObsidianTodo(todo: ObsidianTodo): void {
	const current = todos().find((t) => t.id === todo.id) ?? todo;
	try {
		const file = Gio.File.new_for_path(current.filePath);
		if (file.query_exists(null)) {
			file.delete(null);
		}
		removeDirIfEmpty(GLib.path_get_dirname(current.filePath));
	} catch (e) {
		console.error("Failed to delete Obsidian task:", current.filePath, e);
	}
	refreshObsidianData(false);
}

export function openNoteInObsidian(relPath?: string): void {
	const uri = relPath
		? `obsidian://open?vault=${encodeURIComponent(VAULT_NAME)}&file=${encodeURIComponent(relPath.replace(/\.md$/, ""))}`
		: `obsidian://open?vault=${encodeURIComponent(VAULT_NAME)}`;
	execAsync(["xdg-open", uri]).catch(() => {});
}
