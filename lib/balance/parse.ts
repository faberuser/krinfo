export const TARGET_KINDS = ["hero", "boss", "artifact", "bugfix", "other"] as const
export type TargetKind = (typeof TARGET_KINDS)[number]
/** Kinds whose names are in the game data. The others are named freely. */
export const LISTED_KINDS = ["hero", "boss", "artifact"] as const
export type ListedKind = (typeof LISTED_KINDS)[number]

export const isListed = (kind: TargetKind): kind is ListedKind => LISTED_KINDS.includes(kind as ListedKind)

export interface ProposalEntry {
	kind: TargetKind
	name: string
	note: string
	body: string
}

export type KnownNames = Record<ListedKind, string[]>

export const LIMITS = { body: 10_000, note: 200, name: 60, comment: 4_000, entries: 100 }

/** Heroes own the bare name, since some (Apocalypsion, Tyrfas) are also bosses. */
export function targetKey(kind: TargetKind, name: string): string {
	const slug = name
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.replace(/^-+|-+$/g, "")
	return kind === "hero" ? slug : `${kind}-${slug}`
}

/** Where the picture is among the game's assets. */
export function portraitFile(kind: ListedKind, name: string): string {
	if (kind === "hero") return `heroes/${name}/ico.png`
	return `${kind === "boss" ? "bosses" : "artifacts"}/${name}.png`
}

function findName(names: string[], name: string) {
	return names.find((known) => known.toLowerCase() === name.toLowerCase())
}

/** Use the game's spelling when the name is known. */
export function canonicalName(kind: TargetKind, name: string, known: KnownNames): string {
	const trimmed = name.trim().replace(/\s+/g, " ")
	return (isListed(kind) && findName(known[kind], trimmed)) || trimmed
}

function parseHeading(line: string, known: KnownNames) {
	const text = line.replace(/^[#>*_\s-]+|[*_:\s]+$/g, "")
	const bug = /^\[?bug[\s-]?fix\]?\s*[:\-–]?\s+(.+)$/i.exec(text)
	if (bug) return { kind: "bugfix" as const, name: bug[1], note: "" }
	const match = /^(.+?)\s*\(([^)]*)\)$/.exec(text)
	const rawName = match ? match[1] : text
	const note = match ? match[2].trim() : ""
	const hero = findName(known.hero, rawName)
	const boss = findName(known.boss, rawName)
	const artifact = findName(known.artifact, rawName)
	if (boss && (!hero || /\bboss\b/i.test(note))) return { kind: "boss" as const, name: boss, note }
	if (hero) return { kind: "hero" as const, name: hero, note }
	if (artifact) return { kind: "artifact" as const, name: artifact, note }
	return { kind: "other" as const, name: rawName, note }
}

/**
 * Split a Discord balance post into one entry per item. Posts are a name followed by a
 * code block. Selecting a rendered message in Discord can drop the ``` lines, so without them every
 * line that is exactly a known name starts an entry. "Bugfix: what it is" names a bugfix. `ignored` lists text that belongs to no entry.
 */
export function parseProposals(text: string, known: KnownNames): { entries: ProposalEntry[]; ignored: string[] } {
	const entries: ProposalEntry[] = []
	const ignored: string[] = []
	const normalized = text.replace(/\r\n?/g, "\n")

	if (normalized.includes("```")) {
		// Odd pieces are code blocks; the last line before a block is its heading.
		normalized.split("```").forEach((piece, index, pieces) => {
			if (index % 2) {
				// A lone word right after the opening fence is the block's language.
				const body = piece.replace(/^[a-z]+\n/, "").trim()
				const heading = pieces[index - 1].trimEnd().split("\n").pop()!.trim()
				if (heading) entries.push({ ...parseHeading(heading, known), body })
				else if (body) ignored.push(body)
				return
			}
			const lines = piece
				.split("\n")
				.map((line) => line.trim())
				.filter(Boolean)
			ignored.push(...(index < pieces.length - 1 ? lines.slice(0, -1) : lines))
		})
		return { entries, ignored }
	}

	let current: ProposalEntry | null = null
	for (const line of normalized.split("\n")) {
		const heading = line.trim() ? parseHeading(line, known) : null
		if (heading && isListed(heading.kind)) {
			current = { ...heading, body: "" }
			entries.push(current)
		} else if (current) current.body += `${line}\n`
		else if (line.trim()) ignored.push(line.trim())
	}
	for (const entry of entries) entry.body = entry.body.trim()
	return { entries, ignored }
}
