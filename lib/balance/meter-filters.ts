// Imported by the browser too: nothing here may need the server.

/** How a fight can have gone, in the viewer's words. */
export const METER_RESULTS = { win: "Win", loss: "Loss", time: "Time up", left: "Left" }

/** The viewer's names for the modes. */
export const METER_MODES = {
	raid: "Raid",
	worldboss: "World Boss",
	conquest: "Guild Conquest",
	dungeon: "Dungeon",
}

export const METER_SORTS = {
	newest: "Newest upload",
	oldest: "Oldest upload",
	played: "Last played",
	longest: "Longest fight",
	shortest: "Shortest fight",
	boss: "Boss A to Z",
}

export type MeterMode = keyof typeof METER_MODES

/** Which fights the Meter tab shows, and in what order. */
export interface MeterFilters {
	query: string
	mode: MeterMode | null
	boss: string | null
	hero: string | null
	result: keyof typeof METER_RESULTS | null
	/** The uploader's ID. */
	uploader: string | null
	sort: keyof typeof METER_SORTS
}

export const NO_FILTERS: MeterFilters = {
	query: "",
	mode: null,
	boss: null,
	hero: null,
	result: null,
	uploader: null,
	sort: "newest",
}

/** What the filters can be set to: only what some uploaded fight has. */
export interface MeterChoices {
	bosses: string[]
	heroes: string[]
	uploaders: { id: string; name: string }[]
}

/** The mode of a chapter, as the viewer has it. The store's MODE_CHAPTERS says the same in SQL. */
export function meterMode(chapter: number): MeterMode {
	if (chapter >= 7001 && chapter <= 7009) return "worldboss"
	if (chapter === 9900) return "conquest"
	return chapter === 10 ? "raid" : "dungeon"
}
