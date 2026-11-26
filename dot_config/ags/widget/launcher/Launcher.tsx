import { execAsync } from "ags/process";
import {
	type AppItem as AppItemType,
	desktopApps,
	getAppUsage,
	recordAppLaunch,
	refreshDesktopApps,
} from "../../services/apps";
import { evaluateMath } from "../../services/calc";
import AppItem from "./AppItem";
import BaseLauncher from "./BaseLauncher";

function fuzzyScore(text: string, query: string): number {
	if (query.length < 2 || query.length > text.length) return 0;

	let qi = 0;
	let firstIdx = -1;
	let lastIdx = -1;
	let consecutive = 0;
	let score = 0;

	for (let ti = 0; ti < text.length && qi < query.length; ti++) {
		if (text[ti] === query[qi]) {
			if (firstIdx === -1) firstIdx = ti;
			lastIdx = ti;

			consecutive++;
			score += 10 + consecutive * 6;

			// Word boundary bonus
			if (ti === 0 || /[\s\-_.]/.test(text[ti - 1])) {
				score += 12;
			}
			qi++;
		} else {
			consecutive = 0;
		}
	}

	if (qi !== query.length) return 0;

	const span = Math.max(1, lastIdx - firstIdx + 1);
	const compactness = (query.length / span) * 25;
	const gapPenalty = (span - query.length) * 1.5;

	return Math.max(50, Math.min(95, Math.round(score + compactness - gapPenalty)));
}

function damerauLevenshtein(a: string, b: string): number {
	const m = a.length;
	const n = b.length;
	const dp: number[][] = Array.from({ length: m + 1 }, () =>
		new Array<number>(n + 1).fill(0),
	);

	for (let i = 0; i <= m; i++) dp[i][0] = i;
	for (let j = 0; j <= n; j++) dp[0][j] = j;

	for (let i = 1; i <= m; i++) {
		for (let j = 1; j <= n; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let val = Math.min(
				dp[i - 1][j] + 1,
				dp[i][j - 1] + 1,
				dp[i - 1][j - 1] + cost,
			);
			if (
				i > 1 &&
				j > 1 &&
				a[i - 1] === b[j - 2] &&
				a[i - 2] === b[j - 1]
			) {
				val = Math.min(val, dp[i - 2][j - 2] + cost);
			}
			dp[i][j] = val;
		}
	}
	return dp[m][n];
}

function typoScore(name: string, query: string): number {
	if (query.length < 3) return 0;
	const maxDist = query.length <= 4 ? 1 : query.length <= 8 ? 2 : 3;

	const candidates = [name, ...name.split(/[\s\-_]+/).filter(Boolean)];
	let best = 0;

	for (const word of candidates) {
		const targets =
			word.length > query.length
				? [word, word.slice(0, query.length)]
				: [word];

		for (const target of targets) {
			if (Math.abs(target.length - query.length) > maxDist) continue;
			const dist = damerauLevenshtein(query, target);
			if (dist <= maxDist) {
				const base = 45 - dist * 12;
				const firstBonus = word[0] === query[0] ? 6 : 0;
				const lenBonus = target === word ? 2 : 0;
				best = Math.max(best, base + firstBonus + lenBonus);
			}
		}
	}

	return best;
}

function getAppScore(app: AppItemType, query: string): number {
	const name = app.name.toLowerCase();
	const desc = (app.description ?? "").toLowerCase();

	// 1. Точное совпадение имени
	if (name === query) return 1000;

	// 2. Имя начинается с запроса (например, "Telegram" при поиске "te")
	if (name.startsWith(query)) return 800;

	// 3. Отдельное слово в названии начинается с запроса (например, "Web Browser" при поиске "br")
	const words = name.split(/[\s\-_]+/);
	if (words.some((w) => w.startsWith(query))) return 600;

	// 4. Имя содержит запрос внутри
	if (name.includes(query)) return 400;

	// 5. Описание начинается с запроса
	if (desc.startsWith(query)) return 200;

	// 6. Описание содержит запрос (например, "private" с буквами "te")
	if (desc.includes(query)) return 100;

	// 7. Fuzzy-совпадение по подпоследовательности (50..95)
	const subseq = fuzzyScore(name, query);
	if (subseq > 0) return subseq;

	// 8. Опечатки / перестановки букв (Damerau-Levenshtein, 5..45)
	return typoScore(name, query);
}

export default function Launcher() {
	function filterApps(query: string, allApps: AppItemType[]): AppItemType[] {
		const rawQ = query.trim();
		const q = rawQ.toLowerCase();
		const math = evaluateMath(rawQ);

		const list: AppItemType[] = [];
		if (math !== null) {
			list.push({
				id: `calculator-result-${rawQ}`,
				name: `${math.formattedExpression} = ${math.formattedResult}`,
				description: "Copy Result",
				launch: () => {
					execAsync([
						"bash",
						"-c",
						"printf '%s' \"$1\" | wl-copy",
						"--",
						math.rawResult,
					]).catch(() => {});
				},
			});
		}

		if (!q) return [...list, ...allApps.slice(0, 30)];

		const scored = allApps
			.map((app) => ({ app, score: getAppScore(app, q) }))
			.filter((item) => item.score > 0)
			.sort((a, b) => {
				if (b.score !== a.score) return b.score - a.score;
				const bUsage = getAppUsage(b.app.id);
				const aUsage = getAppUsage(a.app.id);
				if (bUsage !== aUsage) return bUsage - aUsage;
				if (a.app.name.length !== b.app.name.length) {
					return a.app.name.length - b.app.name.length;
				}
				return a.app.name.localeCompare(b.app.name);
			})
			.map((item) => item.app);

		return [...list, ...scored].slice(0, 30);
	}

	return (
		<BaseLauncher<AppItemType>
			name="launcher"
			className="Launcher"
			placeholder="Search..."
			searchIcon="system-search-symbolic"
			emptyIcon="edit-find-symbolic"
			emptyTitle="No applications found"
			emptySubtitle="Try changing your search query"
			items={desktopApps}
			onOpen={refreshDesktopApps}
			getId={(item) => item.id}
			filterItems={filterApps}
			onLaunch={(item) => {
				recordAppLaunch(item.id);
				item.launch();
			}}
			renderItem={(item, index, selectedIndex, selectIndex, handleLaunch, query) => (
				<AppItem
					item={item}
					index={index}
					selectedIndex={selectedIndex}
					onSelect={selectIndex}
					onLaunch={handleLaunch}
					query={query}
				/>
			)}
		/>
	);
}
