import type { Usage, UsageContent, UsageHero, UsageRow } from "@/lib/balance/usage"

/** The view that lists every hero instead of one content. It is the first one shown. */
export const ALL_HEROES = "heroes"

export const HERO_CLASSES = ["Knight", "Warrior", "Assassin", "Archer", "Mechanic", "Wizard", "Priest"]

/** The first of each is the default. */
export const USAGE_SORTS = {
	all: "Most brought",
	top: "Most brought by top 25%",
	gap: "Top 25% against everyone",
	score: "Score",
	name: "Name",
} as const
export const HERO_SORTS = {
	built: "Most at level 100 T5",
	owned: "Most owned",
	used: "Highest % used in recorded PvE",
	soul: "Highest % at SW advancement 2",
	name: "Name",
} as const

export interface UsageView {
	content: string
	hero: string | null
	/** Words in the hero's name. */
	q: string
	/** One of HERO_CLASSES. */
	type: string | null
	sort: string | null
	reverse: boolean
}

type Param = string | string[] | undefined

/** What the address asks for. Content, heroes and filters that don't exist count as not given. */
export function readUsageView(usage: Usage | null, params: Record<string, Param>): UsageView {
	const text = (value: Param) => (typeof value === "string" && value ? value.slice(0, 100) : null)
	const asked = text(params.content)
	const content = usage?.contents.find(({ key }) => key === asked)
	const hero = text(params.hero)
	const type = text(params.type)
	const sort = text(params.sort)
	return {
		content: content?.key ?? ALL_HEROES,
		hero: usage?.heroes.some((one) => one.hero === hero) ? hero : null,
		q: text(params.q)?.trim() ?? "",
		type: type && HERO_CLASSES.includes(type) ? type : null,
		sort: sortOptions(content).some(([key]) => key === sort) ? sort : null,
		reverse: params.order === "reverse",
	}
}

export function usagePath({ content, hero, q, type, sort, reverse }: Partial<UsageView>): string {
	const params = new URLSearchParams()
	const values = {
		content: content === ALL_HEROES ? null : content,
		hero,
		q,
		type,
		sort,
		order: reverse ? "reverse" : null,
	}
	for (const [key, value] of Object.entries(values)) if (value) params.set(key, value)
	return params.size ? `/balance/usage?${params}` : "/balance/usage"
}

/** What a list can be sorted by, the default first. */
export function sortOptions(content?: UsageContent): [string, string][] {
	if (!content) return Object.entries(HERO_SORTS)
	return Object.entries(USAGE_SORTS).flatMap(([key, label]): [string, string][] => {
		if ((key === "top" || key === "gap") && !content.topPlayers) return []
		return [[key, key === "score" ? scoreLabel(content) : label]]
	})
}

export function scoreLabel({ measure }: UsageContent): string {
	return measure === "wins" ? "Win rate" : measure === "clears" ? "Clear rate" : "Median best score"
}

/** The headings contents are listed under. */
export function contentGroup({ measure }: UsageContent): string {
	return measure === "wins" ? "PvP" : "PvE"
}

/** Keeps the heroes whose name and class match. */
export function filterHeroes<T extends { hero: string }>(
	rows: T[],
	{ q, type }: Pick<UsageView, "q" | "type">,
	classes: Record<string, string>,
): T[] {
	const words = q.toLowerCase().split(/\s+/).filter(Boolean)
	return rows.filter(
		({ hero }) => (!type || classes[hero] === type) && words.every((word) => hero.toLowerCase().includes(word)),
	)
}

/** Highest first, or lowest when reversed. Rows without a value stay last either way. */
function byValue<T extends { hero: string }>(
	rows: T[],
	value: (row: T) => number | undefined,
	{ sort, reverse }: Pick<UsageView, "sort" | "reverse">,
): T[] {
	const turn = reverse ? -1 : 1
	if (sort === "name") return rows.toSorted((a, b) => turn * a.hero.localeCompare(b.hero))
	return rows.toSorted((a, b) => {
		const [x, y] = [value(a), value(b)]
		if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined)
		return turn * (y - x)
	})
}

/** How much more the best quarter brings a hero than everyone does, in percentage points. */
export const gap = (row: UsageRow) => (row.topShare ?? row.share) - row.share

export function sortRows(rows: UsageRow[], view: Pick<UsageView, "sort" | "reverse">): UsageRow[] {
	const by: Record<string, (row: UsageRow) => number | undefined> = {
		top: (row) => row.topShare,
		gap,
		score: (row) => row.medianScore ?? row.winRate,
	}
	return byValue(rows, by[view.sort ?? ""] ?? ((row) => row.players), view)
}

/** The share of players who built a hero and brought them to any recorded PvE content. */
export const usedShare = ({ used, built }: UsageHero) => (built ? (100 * used) / built : 0)

/** The share of players who built a hero and have the Soul Weapon at advancement 2. */
export const soulShare = ({ sw2, built }: UsageHero) => (built ? (100 * sw2) / built : 0)

export function sortHeroes(
	heroes: UsageHero[],
	view: Pick<UsageView, "sort" | "reverse">,
	minPlayers: number,
): UsageHero[] {
	const by: Record<string, (row: UsageHero) => number | undefined> = {
		owned: ({ owned }) => owned,
		// Shares of a handful of players would take both ends of the list.
		used: (row) => (row.built >= minPlayers ? usedShare(row) : undefined),
		soul: (row) => (row.built >= minPlayers ? soulShare(row) : undefined),
	}
	return byValue(heroes, by[view.sort ?? ""] ?? (({ built }) => built), view)
}

const short = new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 })

export function formatScore(measure: UsageContent["measure"], value: number): string {
	if (measure === "waves") return `Wave ${Math.round(value)}`
	if (measure === "level") return `Level ${Math.round(value)}`
	return short.format(value)
}
