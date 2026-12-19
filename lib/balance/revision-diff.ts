import { diffText, type TextPart } from "@/lib/stats/text-diff"

export type DiffLine = { kind: "same" | "added" | "removed"; text: string } | { kind: "changed"; parts: TextPart[] }

/** How much of two lines must match before they count as one edited line. */
const SAME_LINE = 0.5
/** With fewer lines in common than this, a revision is a new text rather than an edit. */
const SAME_TEXT = 0.3
const MAX_PAIRS = 250_000

const wordsOf = (line: string) => line.toLowerCase().match(/[\p{L}\p{N}.]+/gu) ?? []

/** Shared words of two lines, from 0 to 1. */
function similarity(a: string[], b: string[]): number {
	if (!a.length || !b.length) return 0
	const left = new Map<string, number>()
	for (const word of a) left.set(word, (left.get(word) ?? 0) + 1)
	let shared = 0
	for (const word of b) {
		const count = left.get(word) ?? 0
		if (!count) continue
		shared++
		left.set(word, count - 1)
	}
	return (2 * shared) / (a.length + b.length)
}

/** Neighbouring changed words become one removed and one added piece, instead of taking turns. */
function joinWords(parts: TextPart[]): TextPart[] {
	const joined: TextPart[] = []
	let removed = ""
	let added = ""
	const flush = () => {
		// A space that both sides kept belongs after the change, not inside it.
		const space = removed && added && /\s$/.test(removed) && /\s$/.test(added) ? " " : ""
		if (space) [removed, added] = [removed.trimEnd(), added.trimEnd()]
		if (removed) joined.push({ kind: "removed", text: removed })
		if (added) joined.push({ kind: "added", text: added })
		if (space) joined.push({ kind: "same", text: space })
		removed = added = ""
	}
	for (const { kind, text } of parts) {
		if (kind === "removed") removed += text
		else if (kind === "added") added += text
		else if (!text.trim() && removed && added) {
			removed += text
			added += text
		} else {
			flush()
			joined.push({ kind, text })
		}
	}
	flush()
	return joined
}

/** What an edit changed, line by line, or null when the text was rewritten and comparing it wouldn't help. */
export function diffRevisions(from: string, to: string): DiffLine[] | null {
	const split = (text: string) =>
		text
			.split("\n")
			.map((line) => line.trim())
			.filter(Boolean)
	const a = split(from)
	const b = split(to)
	if (a.length * b.length > MAX_PAIRS) return null
	const aWords = a.map(wordsOf)
	const bWords = b.map(wordsOf)
	const match = a.map((line, i) =>
		b.map((other, j) => {
			if (line === other) return 1
			const score = similarity(aWords[i], bWords[j])
			return score >= SAME_LINE ? score : 0
		}),
	)
	// The best total match of lines that keeps both texts in order.
	const best = Array.from({ length: a.length + 1 }, () => new Float64Array(b.length + 1))
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], match[i][j] ? match[i][j] + best[i + 1][j + 1] : 0)

	const lines: DiffLine[] = []
	let common = 0
	for (let i = 0, j = 0; i < a.length || j < b.length;) {
		const score = i < a.length && j < b.length ? match[i][j] : 0
		if (score && best[i][j] === score + best[i + 1][j + 1]) {
			common++
			lines.push(
				a[i] === b[j]
					? { kind: "same", text: b[j] }
					: { kind: "changed", parts: joinWords(diffText(a[i], b[j], "en")) },
			)
			i++
			j++
		} else if (i < a.length && (j === b.length || best[i + 1][j] >= best[i][j + 1]))
			lines.push({ kind: "removed", text: a[i++] })
		else lines.push({ kind: "added", text: b[j++] })
	}
	return common / Math.min(a.length, b.length) >= SAME_TEXT ? lines : null
}
