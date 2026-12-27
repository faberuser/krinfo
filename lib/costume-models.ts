// Costume art uses readable names ("School"), 3D models use the game's internal ones ("Cos16SL").
// Each rule pairs one theme's art names with its model names.
const MODEL_RULES: readonly { art: RegExp; model: RegExp }[] = [
	{ art: /\b(corrupted|curropted) swimsuit\b/i, model: /^Cos\d+Fallen/i },
	{ art: /\bhalloween\b/i, model: /Cos\d+Halloween/i },
	{ art: /\bwedding\b/i, model: /Cos\d+Wedding/i },
	{ art: /\bswimsuit\b/i, model: /Cos\d+Summer/i },
	{ art: /\bchristmas\b/i, model: /Cos\d+Christmas/i },
	{ art: /\b(school|scool)\b/i, model: /Cos\d+SL/ },
	{ art: /\b(league of honor|glory)\b/i, model: /Cos\d+Glory/i },
	{ art: /\b(world|word)\b/i, model: /Cos\d+NewYear/i },
	{ art: /\bidol\b/i, model: /Cos\d+Idol/i },
	{ art: /\bfrozen\b/i, model: /Cos\d+(Frozen|Ice)/i },
	{ art: /\bdessert\b/i, model: /Cos\d+Dess+ert/i },
	{ art: /\b(maid|butler)\b/i, model: /Cos\d+Maid/i },
	{ art: /\bworking\b/i, model: /Cos\d+Job/i },
	{ art: /\blegend\b/i, model: /Cos\d+Legend/i },
	{ art: /\bsubstory\b/i, model: /Substory/i },
	{ art: /\bsincere\b/i, model: /Cos\d+Thanks/i },
	{ art: /\bashen\b/i, model: /Cos\d+Ash/i },
	{ art: /\blimited\b/i, model: /Cos\d+Advance/i },
	{ art: /^(mitra|pansirone)\b/i, model: /Cos\d+April/i },
	{ art: /\bsci-fi\b/i, model: /Cos\d+UserPick/i },
	{ art: /\b(casual|sport|pajama)\b/i, model: /Cos\d+(DailyLook|Casual|UserPick)/i },
]

// Pairs that names alone get wrong, checked against the model textures.
const OVERRIDES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
	Frey: { World: "Cos19NewYear", "Second World": "Cos18NewYear" },
	Lewisia: {
		"Swimsuit (3 star)": "Vari03_Cos17Summer",
		"Swimsuit (4 star)": "Vari04_Cos17Summer",
		"Swimsuit (5 star)": "Vari05_Cos17Summer",
		Wedding: "Vari05_Cos18Wedding",
	},
	Mirianne: { Fallen: "Cos19UserPick01", Casual: "Cos19UserPick02" },
}

/** Plain costumes come first, then "Second ...", "Third ..." and swimsuit versions of another theme. */
function artRank(name: string): number {
	if (/^third\b/i.test(name)) return 3
	if (/^second\b/i.test(name)) return 2
	if (/\b(edited|swimsuit)\b/i.test(name) && !/^swimsuit\b/i.test(name)) return 1
	return 0
}

/** Models are numbered by release year; "Cos17Summer" precedes "Cos17Summer02". */
function compareModels(a: string, b: string): number {
	const year = (key: string) => Number(/Cos(\d+)/.exec(key)?.[1] ?? 0)
	return year(a) - year(b) || a.length - b.length || a.localeCompare(b)
}

/** Match a hero's costume names to model names. Costumes without a confident match are left out. */
export function matchCostumeModels(
	heroId: string,
	costumeNames: readonly string[],
	modelKeys: readonly string[],
): Record<string, string> {
	const matches: Record<string, string> = {}
	const art = new Set(costumeNames)
	const variants = modelKeys.filter((key) => /^Vari\d+$/.test(key)).sort()
	const models = new Set(modelKeys.filter((key) => !variants.includes(key)).sort(compareModels))

	const pair = (name: string, key: string) => {
		matches[name] = key
		art.delete(name)
		models.delete(key)
	}

	for (const [name, key] of Object.entries(OVERRIDES[heroId] ?? {})) {
		if (art.has(name) && models.has(key)) pair(name, key)
	}

	// "Vari" models are the default look per star grade; the art shows the highest one.
	if (art.has("Basic")) {
		const key = variants.at(-1)
		if (key) matches.Basic = key
		art.delete("Basic")
	}

	for (const rule of MODEL_RULES) {
		const names = [...art].filter((name) => rule.art.test(name)).sort((a, b) => artRank(a) - artRank(b))
		const keys = [...models].filter((key) => rule.model.test(key))
		names.slice(0, keys.length).forEach((name, index) => pair(name, keys[index]))
		// Leftovers are alternate forms of the same costume, not candidates for other names.
		if (names.length > 0) keys.slice(names.length).forEach((key) => models.delete(key))
	}

	// One costume and one model left over belong together, e.g. "Sci-Fi" and "Cos19UserPick".
	if (art.size === 1 && models.size === 1) pair([...art][0], [...models][0])

	return matches
}
