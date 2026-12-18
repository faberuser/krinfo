export const TARGET_KINDS = ["hero", "boss", "other"] as const
export type TargetKind = (typeof TARGET_KINDS)[number]

export interface ProposalEntry {
	kind: TargetKind
	name: string
	note: string
	body: string
}

export interface KnownNames {
	hero: string[]
	boss: string[]
}

export const LIMITS = { body: 10_000, note: 200, name: 60, title: 100, comment: 4_000, entries: 100 }

/** Heroes own the bare name, since some (Apocalypsion, Tyrfas) are also bosses. */
export function targetKey(kind: TargetKind, name: string): string {
	const slug = name
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.replace(/^-+|-+$/g, "")
	return kind === "hero" ? slug : `${kind}-${slug}`
}

function findName(names: string[], name: string) {
	return names.find((known) => known.toLowerCase() === name.toLowerCase())
}

/** Use the game's spelling when the name is known. */
export function canonicalName(kind: TargetKind, name: string, known: KnownNames): string {
	const trimmed = name.trim().replace(/\s+/g, " ")
	return (kind !== "other" && findName(known[kind], trimmed)) || trimmed
}

function parseHeading(line: string, known: KnownNames) {
	const text = line.replace(/^[#>*_\s-]+|[*_:\s]+$/g, "")
	const match = /^(.+?)\s*\(([^)]*)\)$/.exec(text)
	const rawName = match ? match[1] : text
	const note = match ? match[2].trim() : ""
	const hero = findName(known.hero, rawName)
	const boss = findName(known.boss, rawName)
	const kind: TargetKind = boss && (!hero || /\bboss\b/i.test(note)) ? "boss" : hero ? "hero" : "other"
	return { kind, name: (kind === "boss" ? boss : hero) ?? rawName, note }
}

/**
 * Split a Discord balance post into one entry per hero or boss. Posts are a name followed by a
 * code block. Selecting a rendered message in Discord can drop the ``` lines, so without them every
 * line that is exactly a known name starts an entry. `ignored` lists text that belongs to no entry.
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
		if (heading && heading.kind !== "other") {
			current = { ...heading, body: "" }
			entries.push(current)
		} else if (current) current.body += `${line}\n`
		else if (line.trim()) ignored.push(line.trim())
	}
	for (const entry of entries) entry.body = entry.body.trim()
	return { entries, ignored }
}
