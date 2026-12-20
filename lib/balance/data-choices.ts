import type { DataSubject } from "@/lib/balance/data"
import { knownNames } from "@/lib/balance/names"
import { LISTED_KINDS, targetKey } from "@/lib/balance/parse"
import type { BalanceStore } from "@/lib/balance/store"

/** What the entry form can choose from: names from the game data and the board, and the tags in use. */
export async function dataChoices(store: BalanceStore) {
	const names = await knownNames()
	const entries = store.data.entries()
	const subjects = new Map<string, DataSubject>()
	for (const { key, kind, name } of store.targets()) subjects.set(key, { key, kind, name })
	for (const entry of entries) for (const subject of entry.subjects) subjects.set(subject.key, subject)
	for (const kind of LISTED_KINDS)
		for (const name of names[kind]) subjects.set(targetKey(kind, name), { key: targetKey(kind, name), kind, name })
	return {
		knownSubjects: [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name)),
		knownTags: [...new Set(entries.flatMap((entry) => entry.tags))].sort(),
	}
}
