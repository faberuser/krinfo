import { targetKey } from "@/lib/balance/parse"
import type { TargetView } from "@/lib/balance/types"

/** A pull request that reached the test server. */
export interface DeployedPull {
	number: number
	/** Its title and description. */
	text: string
	commits: { message: string; date: string }[]
}

/** Commits that don't change the game, whatever they mention. */
const OTHER_WORK = /^(build|chore|ci|docs|refactor|revert|style|test)\b/i
const slug = (text: string) => targetKey("hero", text)

/**
 * The approved changes these pull requests contain, with the pull request's number. Either they name
 * the revision ("theo-r3"), or a commit starts with the item's name ("feat: theo s2 ..."). A commit
 * doesn't say which revision it is, so it must be newer than the revision's text.
 */
export function deployedChanges(targets: TargetView[], pulls: DeployedPull[]): [TargetView, number][] {
	const found = new Map<TargetView, number>()
	const waiting = targets.filter((target) => target.stage === "approved")
	for (const { number, text, commits } of pulls) {
		const all = [text, ...commits.map(({ message }) => message)].join("\n")
		for (const target of waiting) {
			// Keys are only letters, digits and hyphens.
			const ref = `(?<![\\p{L}\\p{N}-])${target.key}-r${target.number}(?![\\p{L}\\p{N}])`
			if (new RegExp(ref, "iu").test(all)) found.set(target, number)
		}
		for (const { message, date } of commits) {
			const title = message.split("\n")[0]
			if (OTHER_WORK.test(title)) continue
			const subject = `${slug(title.replace(/^\w+(\([^)]*\))?!?:/, ""))}-`
			const named = targets.filter(({ name }) => subject.startsWith(`${slug(name)}-`))
			// "Theo's Sword" isn't about Theo. Two items with one name can't be told apart.
			const longest = Math.max(...named.map(({ name }) => slug(name).length))
			const matches = named.filter((target) => slug(target.name).length === longest && waiting.includes(target))
			if (matches.length === 1 && Date.parse(date) >= matches[0].createdAt) found.set(matches[0], number)
		}
	}
	return [...found]
}
