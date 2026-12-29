import type { TargetKind } from "@/lib/balance/parse"
import { dayIn } from "@/lib/balance/time"
import type { BalanceUser, TargetView, Verdict } from "@/lib/balance/types"

export const KIND_SUFFIX: Record<TargetKind, string> = {
	hero: "",
	boss: " (boss)",
	artifact: " (artifact)",
	bugfix: " (bugfix)",
	other: " (other)",
}

export const KIND_LABELS: Record<TargetKind, string> = {
	hero: "Heroes",
	boss: "Bosses",
	artifact: "Artifacts",
	bugfix: "Bugfixes",
	other: "Other",
}

/**
 * Changes that contain every searched word in their name, type, text, note or author. Those with a
 * match in the name come first, since texts often mention other heroes.
 */
export function searchTargets(targets: TargetView[], q: string): TargetView[] {
	const words = q.toLowerCase().split(/\s+/).filter(Boolean)
	if (!words.length) return targets
	const has = (text: string) => words.every((word) => text.toLowerCase().includes(word))
	const named = targets.filter((target) => has(target.name))
	const others = targets.filter(
		(target) =>
			!named.includes(target) &&
			has([target.name, target.kind, target.body, target.note, target.authorName].join("\n")),
	)
	return [...named, ...others]
}

/** Changes on staging or live by the day they were marked there, in this time zone, newest day first. */
export function byReleaseDay<Item extends { target: TargetView }>(
	items: Item[],
	timeZone: string,
): { title: string; items: Item[] }[] {
	const readable = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone })
	const day = ({ target }: Item) => (target.releasedAt === null ? "" : dayIn(target.releasedAt, timeZone))
	return [...Map.groupBy(items, day)]
		.sort(([a], [b]) => (a < b ? 1 : -1))
		.map(([date, group]) => ({
			title: date ? readable.format(group[0].target.releasedAt!) : "Date unknown",
			items: group,
		}))
}

/** Votes to show. Once a revision is approved, its approvers stay listed even if they leave the role. */
export function voters(target: TargetView, verdict: Verdict): string[] {
	return target.votes
		.filter((vote) => vote.verdict === verdict)
		.filter(
			(vote) =>
				vote.counts ||
				(verdict === "approve" && target.status !== "review") ||
				(verdict === "release" && target.released),
		)
		.map((vote) => vote.name)
}

/** Who approved it, naming the owner when they skipped the usual approvals. */
export function approvedBy(target: TargetView): string | undefined {
	const approvals = voters(target, "approve")
	const parts = [
		approvals.length && `Approved by ${approvals.join(", ")}`,
		target.overriddenBy && `Approved by ${target.overriddenBy} as owner override`,
	].filter(Boolean)
	return parts.length ? parts.join(". ") : undefined
}

/** Who approved the release, or how many approvals it has so far. */
export function releaseProgress(target: TargetView, required: number): string | undefined {
	const names = voters(target, "release")
	if (target.releaseOverriddenBy) return `Release approved by ${target.releaseOverriddenBy} as owner override`
	if (target.released) return `Release approved by ${names.join(", ")}`
	if (target.stage !== "test") return undefined
	return `${names.length} of ${required} release approvals${names.length ? `: ${names.join(", ")}` : ""}`
}

const moreApprovals = (count: number) => `${count} more ${count === 1 ? "approval" : "approvals"}`

/** One sentence on where a change stands and what it is waiting for. */
export function nextStep(target: TargetView, required: number): string {
	const changes = voters(target, "changes")
	const problems = voters(target, "fail")
	const works = voters(target, "pass")
	switch (target.stage) {
		case "review":
			if (changes.length) return `${changes.join(", ")} asked for changes. It needs a new revision.`
			return `Needs ${moreApprovals(required - voters(target, "approve").length)}.`
		case "approved":
			return "Approved. Waiting to be built and put on the test server."
		case "test":
			if (problems.length) return `${problems.join(", ")} found a problem in test. It needs a new revision.`
			if (works.length)
				return `Works for ${works.join(", ")}. Needs ${moreApprovals(required - voters(target, "release").length)} before staging and live.`
			return "On the test server. Waiting for someone to try it."
		case "ready":
			return "Tested and approved for release. Waiting to be put on staging."
		case "staging":
			return "On staging. Going live is the last step."
		case "live":
			return "Done. Players have it."
		case "closed":
			return "Closed. Write a new revision to bring it back."
	}
}

/** Everyone on the team except viewers. */
export const canEdit = (user: BalanceUser) => user.role !== null && user.role !== "viewer"

/** Approvers and owners, also for what they wrote themselves. */
export function canReview(user: BalanceUser, target: TargetView) {
	return (
		(user.role === "owner" || user.role === "approver") &&
		!target.overriddenBy &&
		(target.stage === "review" || target.stage === "approved")
	)
}

/** Waiting for this person: in review, and not voted on by them yet. */
export function needsReview(user: BalanceUser, target: TargetView) {
	return target.stage === "review" && canReview(user, target) && !target.votes.some((vote) => vote.userId === user.id)
}

/** Those already on staging or live got there before releases needed approval, and may go on. */
export const mayRelease = (target: TargetView) =>
	target.released || target.stage === "staging" || target.stage === "live"

/** Approvers and owners decide whether a tested revision may go to staging and live. */
export function canRelease(user: BalanceUser, target: TargetView) {
	return (user.role === "owner" || user.role === "approver") && target.stage === "test"
}

/** Waiting for this person's release approval: it works in test, and nobody found a problem. */
export function needsRelease(user: BalanceUser, target: TargetView) {
	return (
		canRelease(user, target) &&
		voters(target, "pass").length > 0 &&
		!voters(target, "fail").length &&
		!target.votes.some((vote) => vote.userId === user.id && vote.verdict === "release")
	)
}

/** On the test server, and this person hasn't said how it went. */
export function needsTesting(user: BalanceUser, target: TargetView) {
	return (
		canEdit(user) &&
		target.stage === "test" &&
		!target.votes.some((vote) => vote.userId === user.id && (vote.verdict === "pass" || vote.verdict === "fail"))
	)
}

/** Written by this person, and sent back in review or after testing. */
export function needsRewrite(user: BalanceUser, target: TargetView) {
	const verdict = target.stage === "review" ? "changes" : target.stage === "test" ? "fail" : null
	return (
		canEdit(user) &&
		verdict !== null &&
		target.authorId === user.id &&
		target.votes.some((vote) => vote.counts && vote.verdict === verdict)
	)
}

/** What to paste when implementing: the approved text plus the line that names the revision in a pull request. */
export function implementationText(targets: TargetView[]): string {
	return targets
		.map((target) => {
			const note = target.note ? ` - ${target.note}` : ""
			const heading = `${target.name}${KIND_SUFFIX[target.kind]} r${target.number}${note}`
			return `${heading}\n${target.body}\n\nProposal: ${target.key}-r${target.number}`
		})
		.join("\n\n----\n\n")
}
