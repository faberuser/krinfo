export interface CostumeCategory {
	id: string
	label: string
}

// Costume names come from image filenames. A costume can match several themes,
// e.g. "Halloween Swimsuit". Patterns also cover typos present in the data.
const CATEGORY_RULES: readonly (CostumeCategory & { pattern: RegExp })[] = [
	{ id: "swimsuit", label: "Swimsuit", pattern: /\bswimsuit\b/i },
	{ id: "halloween", label: "Halloween", pattern: /\bhalloween\b/i },
	{ id: "christmas", label: "Christmas", pattern: /\bchristmas\b/i },
	{ id: "wedding", label: "Wedding", pattern: /\bwedding\b/i },
	{ id: "school", label: "School", pattern: /\b(school|scool)\b/i },
	{ id: "league-of-honor", label: "League of Honor", pattern: /\bleague of honor\b/i },
	{ id: "world", label: "World", pattern: /\b(world|word)\b/i },
	{ id: "casual", label: "Casual", pattern: /\bcasual\b/i },
	{ id: "idol", label: "Idol", pattern: /\bidol\b/i },
	{ id: "limited", label: "Limited", pattern: /\blimited\b/i },
	{ id: "frozen", label: "Frozen", pattern: /\bfrozen\b/i },
	{ id: "dessert", label: "Dessert", pattern: /\bdessert\b/i },
	{ id: "working", label: "Working", pattern: /\bworking\b/i },
	{ id: "maid", label: "Maid", pattern: /\bmaid\b/i },
	{ id: "butler", label: "Butler", pattern: /\bbutler\b/i },
	{ id: "substory", label: "Substory", pattern: /\bsubstory\b/i },
	{ id: "legend", label: "Legend", pattern: /\blegend\b/i },
	{ id: "ashen", label: "Ashen", pattern: /\bashen\b/i },
	{ id: "sport", label: "Sport", pattern: /\bsport\b/i },
	{ id: "pajama", label: "Pajama", pattern: /\bpajama\b/i },
	{ id: "fallen", label: "Fallen", pattern: /\bfallen\b/i },
	{ id: "sci-fi", label: "Sci-Fi", pattern: /\bsci-fi\b/i },
	{ id: "basic", label: "Basic", pattern: /\bbasic\b/i },
]

const OTHER_CATEGORY: CostumeCategory = { id: "other", label: "Other" }

export const COSTUME_CATEGORIES: readonly CostumeCategory[] = [
	...CATEGORY_RULES.map(({ id, label }) => ({ id, label })),
	OTHER_CATEGORY,
]

// Every hero has a default look and "Other" isn't a theme, so both are listed last.
export const TRAILING_CATEGORY_IDS: ReadonlySet<string> = new Set(["basic", OTHER_CATEGORY.id])

/** Every category a costume belongs to; never empty. */
export function getCostumeCategories(costumeName: string): CostumeCategory[] {
	const name = costumeName.replace(/_/g, " ")
	const matches = CATEGORY_RULES.filter(({ pattern }) => pattern.test(name)).map(({ id, label }) => ({ id, label }))
	return matches.length > 0 ? matches : [OTHER_CATEGORY]
}
