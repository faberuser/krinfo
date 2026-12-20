import { createHash } from "node:crypto"
import {
	KIND_SUFFIX,
	canEdit,
	canRelease,
	canReview,
	needsRelease,
	needsReview,
	needsRewrite,
	needsTesting,
	nextStep,
	voters,
} from "@/lib/balance/status"
import { diffRevisions } from "@/lib/balance/revision-diff"
import type { BalanceStore } from "@/lib/balance/store"
import {
	STAGE_LABELS,
	type BalanceUser,
	type Notice,
	type RevisionRef,
	type Stage,
	type TargetView,
} from "@/lib/balance/types"

type ButtonStyle = "primary" | "secondary" | "success" | "danger"

export type BotButton = { label: string } & ({ id: string; style: ButtonStyle } | { url: string })

export interface BotSelect {
	id: string
	placeholder: string
	options: { label: string; value: string; description: string }[]
}

/** A Discord message. The bot sends it as it is, so all wording and rules stay on this side. */
export interface BotMessage {
	content: string
	/** Discord IDs that `content` may ping. */
	pings: string[]
	/** A Discord embed object. */
	embed: { title?: string; description: string; color: number; url?: string } | null
	/** Up to five rows: one select, or up to five buttons. */
	rows: (BotSelect | BotButton[])[]
}

const COLORS: Record<Stage, number> = {
	review: 0xf59e0b,
	approved: 0x3b82f6,
	test: 0x8b5cf6,
	ready: 0x14b8a6,
	staging: 0x06b6d4,
	live: 0x22c55e,
	closed: 0x6b7280,
}
const RED = 0xef4444

/** The stage a post is about. A post about a tested change asks for its release approval. */
const stageOf = (kind: Exclude<Notice["kind"], "hello" | "changes" | "fail">): Stage =>
	kind === "tested" ? "test" : kind

// Discord allows 4096 characters in an embed's description, 25 options in a select, 100 in an option's label.
const MAX_LIST = 3600
const MAX_TEXT = 3000
const MAX_REASON = 600
const MAX_OPTIONS = 25

export const MINE: BotButton = { label: "What needs me?", id: "mine", style: "secondary" }

/** Their own row, since Discord fits five buttons in one. */
const voteRows = (votes: BotButton[], others: BotButton[]) => (votes.length ? [votes, others] : [others])

/** For everyone who can edit. An older revision can't be edited any more. */
const writeButtons = ({ key, number }: RevisionRef, newest = true): BotButton[] => [
	{ label: "Comment", id: `comment:${key}:${number}`, style: "secondary" },
	...(newest ? [{ label: "Edit", id: `edit:${key}:${number}`, style: "secondary" } as const] : []),
]

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** Names and reasons are shown as typed, not as Discord formatting. */
const plain = (text: string) => text.replace(/[\\*_~`|[\]()<>#]/g, "\\$&")

function codeBlock(text: string, language = ""): string {
	const safe = text.replace(/```/g, "`\u200b``")
	let shown = safe
	if (safe.length > MAX_TEXT) {
		const cut = safe.slice(0, MAX_TEXT)
		shown = cut.slice(0, cut.lastIndexOf("\n") > 0 ? cut.lastIndexOf("\n") : undefined)
	}
	const more = shown.length < safe.length ? "\n*The rest is on the website.*" : ""
	return `\`\`\`${language}\n${shown}\n\`\`\`${more}`
}

/** The new text with `+` and `-` lines, or null when a comparison wouldn't help. */
export function lineDiff(from: string, to: string): string | null {
	const a = from.split("\n")
	const b = to.split("\n")
	if (a.length * b.length > 250_000 || !diffRevisions(from, to)) return null
	const table = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
	// Nothing in common, or only a note changed.
	if (table[0][0] === 0 || from === to) return null
	const lines: string[] = []
	for (let i = 0, j = 0; i < a.length || j < b.length;) {
		if (i < a.length && j < b.length && a[i] === b[j]) {
			lines.push(`  ${a[i++]}`)
			j++
		} else if (i < a.length && (j === b.length || table[i + 1][j] >= table[i][j + 1])) lines.push(`- ${a[i++]}`)
		else lines.push(`+ ${b[j++]}`)
	}
	return lines.join("\n")
}

/** Builds the bot's messages from the board's current state. */
export class NoticeWriter {
	private readonly targets: Map<string, TargetView>
	private readonly required: number

	constructor(
		private readonly store: BalanceStore,
		private readonly siteUrl: string,
	) {
		this.targets = new Map(store.targets().map((target) => [target.key, target]))
		this.required = store.requiredApprovals()
	}

	private label = (target: TargetView, number = target.number) =>
		`${target.name}${KIND_SUFFIX[target.kind]} r${number}`

	private url = (target: TargetView) => `${this.siteUrl}/balance/p/${encodeURIComponent(target.key)}`

	private open = (url = `${this.siteUrl}/balance`): BotButton => ({ label: "Open on the website", url })

	/** Where one change stands, in a few words. */
	private brief(target: TargetView): string {
		if (target.stage === "review") {
			const changes = voters(target, "changes")
			if (changes.length) return `changes asked by ${changes.join(", ")}`
			return `${voters(target, "approve").length} of ${this.required} approvals`
		}
		if (target.stage === "test") {
			const problems = voters(target, "fail")
			const works = voters(target, "pass")
			if (problems.length) return `problem found by ${problems.join(", ")}`
			if (works.length)
				return `works for ${works.join(", ")}, ${voters(target, "release").length} of ${this.required} release approvals`
		}
		return STAGE_LABELS[target.stage].toLowerCase()
	}

	private status(target: TargetView, number: number): string {
		if (target.number !== number) return `Replaced by r${target.number}.`
		const approved =
			target.stage === "review"
				? voters(target, "approve")
				: target.stage === "test"
					? voters(target, "release")
					: []
		return nextStep(target, this.required) + (approved.length ? ` Approved by ${approved.join(", ")}.` : "")
	}

	private list(refs: RevisionRef[]): string {
		const lines: string[] = []
		let length = 0
		for (const { key, number } of refs) {
			const target = this.targets.get(key)
			if (!target) continue
			const state = target.number === number ? this.brief(target) : `replaced by r${target.number}`
			const line = `- [${plain(this.label(target, number))}](${this.url(target)}): ${plain(clip(state, 150))}`
			if ((length += line.length + 1) > MAX_LIST) {
				lines.push(`…and ${refs.length - lines.length} more on the website`)
				break
			}
			lines.push(line)
		}
		return lines.join("\n")
	}

	/** Pickers that open one change privately for the person who uses them. */
	private pickers(targets: TargetView[], prompt: string, rows: number): BotSelect[] {
		const pages: BotSelect[] = []
		for (let start = 0; start < targets.length && pages.length < rows; start += MAX_OPTIONS) {
			const page = targets.slice(start, start + MAX_OPTIONS)
			const range = targets.length > MAX_OPTIONS ? ` (${page[0].name} to ${page.at(-1)!.name})` : ""
			pages.push({
				// Discord wants a different ID for each picker in a message.
				id: `view:${prompt}:${start}`,
				placeholder: clip(prompt + range, 150),
				options: page.map((target) => ({
					label: clip(this.label(target), 100),
					value: `${target.key}:${target.number}`,
					description: clip(this.brief(target), 100),
				})),
			})
		}
		return pages
	}

	/** A revision's text. Later revisions show what changed since the one before. */
	private text(target: TargetView, number: number): string {
		const revisions = this.store.revisions(target.key)
		const revision = revisions.find((entry) => entry.number === number)
		if (!revision) return ""
		const before = revisions.find((entry) => entry.number === number - 1)
		const diff = before && lineDiff(before.body, revision.body)
		const about = `By ${plain(revision.authorName)}`
		return [
			revision.note ? `${about} (${plain(revision.note)})` : about,
			diff ? `Changes since r${number - 1}:\n${codeBlock(diff, "diff")}` : codeBlock(revision.body),
		].join("\n")
	}

	private voteButtons(target: TargetView): BotButton[] {
		const ref = `${target.key}:${target.number}`
		if (target.stage === "review")
			return [
				{ label: "Approve", id: `approve:${ref}`, style: "success" },
				{ label: "Block until changed", id: `changes:${ref}`, style: "danger" },
			]
		if (target.stage === "test")
			return [
				{ label: "Works in test", id: `pass:${ref}`, style: "success" },
				{ label: "Found a problem", id: `fail:${ref}`, style: "danger" },
				{ label: "Approve for release", id: `release:${ref}`, style: "primary" },
			]
		return []
	}

	/** The message for a notice as things stand now. */
	notice(notice: Notice): BotMessage {
		const pings = notice.pings.slice(0, 60)
		const message: BotMessage = {
			content: pings.map((id) => `<@${id}>`).join(" "),
			pings,
			embed: null,
			rows: [],
		}
		if (notice.kind === "hello")
			return {
				...message,
				embed: {
					title: "Balance updates will be posted here",
					description:
						"New changes to review, change requests, approvals and what is on each server. You can vote with the buttons or on the website.",
					color: COLORS.live,
				},
				rows: [[MINE, this.open()]],
			}

		const actor = notice.actorName
		const refs = notice.refs.filter(({ key }) => this.targets.has(key))
		const single = refs.length === 1 ? this.targets.get(refs[0].key)! : null
		const current = refs
			.map(({ key, number }) => ({ target: this.targets.get(key)!, number }))
			.filter(({ target, number }) => target.number === number)
			.map(({ target }) => target)

		if (single) {
			const { number } = refs[0]
			const name = this.label(single, number)
			const status = `**Now:** ${plain(clip(this.status(single, number), 500))}`
			const reason = notice.detail ? `\n${codeBlock(clip(notice.detail, MAX_REASON))}` : ""
			const titles: Record<Exclude<Notice["kind"], "hello">, string> = {
				review: number > 1 ? `New revision to review: ${name}` : `New change to review: ${name}`,
				changes: `${actor} asked for changes to ${name}`,
				fail: `${actor} found a problem in ${name}`,
				approved: `Ready to implement: ${name}`,
				test: `On the test server: ${name}`,
				tested: `Works in test, needs release approval: ${name}`,
				ready: `Ready for staging: ${name}`,
				staging: `On staging: ${name}`,
				live: `Live: ${name}`,
			}
			const body =
				notice.kind === "changes" || notice.kind === "fail"
					? reason.trim()
					: notice.kind === "approved"
						? `${this.text(single, number)}\nLine for the pull request: \`Proposal: ${single.key}-r${number}\``
						: notice.kind === "review" || notice.kind === "test" || notice.kind === "tested"
							? this.text(single, number)
							: ""
			const stage = notice.kind === "changes" || notice.kind === "fail" ? null : stageOf(notice.kind)
			const votable = single.number === number && single.stage === stage
			message.embed = {
				title: clip(plain(titles[notice.kind]), 256),
				url: this.url(single),
				description: [body, status].filter(Boolean).join("\n"),
				color: stage ? COLORS[stage] : RED,
			}
			message.rows = voteRows(votable ? this.voteButtons(single) : [], [
				...writeButtons(refs[0], single.number === number),
				MINE,
				this.open(this.url(single)),
			])
			return message
		}

		const count = `${refs.length} changes`
		const titles: Record<Exclude<Notice["kind"], "hello" | "changes" | "fail">, string> = {
			review: `${count} to review`,
			approved: `Ready to implement: ${count}`,
			test: `On the test server: ${count}`,
			tested: `Works in test, needs release approval: ${count}`,
			ready: `Ready for staging: ${count}`,
			staging: `On staging: ${count}`,
			live: `Live: ${count}`,
		}
		const kind = notice.kind as keyof typeof titles
		const votable = current.filter((target) => target.stage === stageOf(kind))
		message.embed = {
			title: clip(plain(titles[kind]), 256),
			description: `${kind === "review" ? `Written by ${plain(actor)}\n` : ""}${this.list(refs)}`,
			color: COLORS[stageOf(kind)],
		}
		if (kind === "review") message.rows.push(...this.pickers(votable, "Read and vote on one change", 4))
		if (kind === "test") message.rows.push(...this.pickers(votable, "Say how one change went", 4))
		if (kind === "tested") message.rows.push(...this.pickers(votable, "Approve one change for release", 4))
		const buttons: BotButton[] = []
		if (kind === "review" && votable.length)
			buttons.push({ label: "Approve all", id: `all:${notice.id}`, style: "success" })
		buttons.push(MINE, this.open(`${this.siteUrl}/balance?show=${stageOf(kind)}`))
		message.rows.push(buttons)
		return message
	}

	/** One change, with the buttons this person can use. */
	card(user: BalanceUser, key: string, number: number): BotMessage {
		const target = this.targets.get(key)
		if (!target) return reply("That change doesn't exist.")
		const mine = target.votes.filter((vote) => vote.userId === user.id).map((vote) => vote.verdict)
		const allowed = (target.stage === "test" && canEdit(user)) || canReview(user, target)
		const votes = allowed
			? this.voteButtons(target).filter(
					(button) =>
						"id" in button &&
						!mine.some((verdict) => button.id.startsWith(`${verdict}:`)) &&
						(!button.id.startsWith("release:") || canRelease(user, target)),
				)
			: []
		const older = target.number !== number ? `r${number} was replaced. This is the newest revision.\n` : ""
		const own =
			target.stage === "review" && target.authorId === user.id && !allowed
				? " You wrote it, and approvers review it."
				: ""
		return {
			content: "",
			pings: [],
			embed: {
				title: clip(plain(this.label(target)), 256),
				url: this.url(target),
				description: `${older}${this.text(target, target.number)}\n**Now:** ${plain(clip(this.status(target, target.number), 500))}${own}`,
				color: COLORS[target.stage],
			},
			rows: voteRows(votes, [...(canEdit(user) ? writeButtons(target) : []), MINE, this.open(this.url(target))]),
		}
	}

	/** What one person still has to do. */
	mine(user: BalanceUser): BotMessage {
		const targets = [...this.targets.values()]
		const review = targets.filter((target) => needsReview(user, target))
		const test = targets.filter((target) => needsTesting(user, target))
		const release = targets.filter((target) => needsRelease(user, target))
		const rewrite = targets.filter((target) => needsRewrite(user, target))
		const owned = (stage: Stage) =>
			user.role === "owner" ? targets.filter((target) => target.stage === stage) : []
		const sections = [
			["To review", review],
			["To approve for release", release],
			["To try on the test server", test],
			["Needs a new revision from you", rewrite],
			["To implement", owned("approved")],
			["To put on staging", owned("ready")],
		] as const
		const some = sections.some(([, list]) => list.length)
		return {
			content: "",
			pings: [],
			embed: {
				title: some ? "What needs you" : "Nothing needs you right now",
				description: clipLines(
					sections
						.filter(([, list]) => list.length)
						.map(([title, list]) => `**${title} (${list.length})**\n${this.list(list)}`)
						.join("\n"),
				),
				color: some ? COLORS.review : COLORS.live,
			},
			rows: [
				...this.pickers(review, "Read and vote on one change", 2),
				...this.pickers(release, "Approve one change for release", 1),
				...this.pickers(test, "Say how one change went", 1),
				[this.open()],
			],
		}
	}

	/** Everything that isn't finished, by stage. */
	board(): BotMessage {
		const targets = [...this.targets.values()]
		const sections = (["review", "approved", "test", "ready", "staging"] as const)
			.map((stage) => [STAGE_LABELS[stage], targets.filter((target) => target.stage === stage)] as const)
			.filter(([, list]) => list.length)
		return {
			content: "",
			pings: [],
			embed: {
				title: "Balance board",
				url: `${this.siteUrl}/balance`,
				description: sections.length
					? clipLines(
							sections
								.map(([title, list]) => `**${title} (${list.length})**\n${this.list(list)}`)
								.join("\n"),
						)
					: "Nothing is in progress.",
				color: COLORS.approved,
			},
			rows: [[MINE, this.open()]],
		}
	}

	commented(key: string): BotMessage {
		const target = this.targets.get(key)!
		return reply(`Your comment on **${plain(this.label(target))}** was saved. Comments don't block anything.`, [
			MINE,
			this.open(this.url(target)),
		])
	}

	revised(key: string): BotMessage {
		const target = this.targets.get(key)!
		return reply(`**${plain(this.label(target))}** is saved. ${nextStep(target, this.required)}`, [
			MINE,
			this.open(this.url(target)),
		])
	}

	/** After a vote: what it led to. */
	voted(user: BalanceUser, verdict: string, refs: RevisionRef[]): BotMessage {
		const said: Record<string, string> = {
			approve: "You approved",
			changes: "You asked for changes to",
			pass: "You said this works in test:",
			fail: "You reported a problem in",
			release: "You approved the release of",
		}
		const targets = refs.map(({ key }) => this.targets.get(key)!)
		if (targets.length > 1) return reply(`${said[verdict]} ${targets.length} changes.\n${this.list(refs)}`, [MINE])
		const [target] = targets
		return reply(`${said[verdict]} **${plain(this.label(target))}**. ${plain(nextStep(target, this.required))}`, [
			MINE,
			this.open(this.url(target)),
		])
	}

	/** The changes of one post that this person can still approve. */
	approvable(user: BalanceUser, notice: Notice): RevisionRef[] {
		return notice.refs.filter(({ key, number }) => {
			const target = this.targets.get(key)
			return target && target.number === number && needsReview(user, target)
		})
	}

	confirmAll(notice: Notice, refs: RevisionRef[]): BotMessage {
		return reply(`Approve these ${refs.length}?\n${this.list(refs)}`, [
			{ label: `Approve ${refs.length}`, id: `allgo:${notice.id}`, style: "success" },
			MINE,
		])
	}
}

/** Keep whole lines, so links aren't cut in half. */
function clipLines(text: string): string {
	if (text.length <= 4000) return text
	return `${text.slice(0, text.lastIndexOf("\n", 3950))}\n…and more on the website`
}

/** A refusal. What the person wrote comes back whole, so it isn't lost. */
export function refusal(text: string, written = ""): BotMessage {
	const message = reply(text, [MINE])
	if (!written) return message
	const safe = written.replace(/```/g, "`\u200b``")
	return {
		...message,
		content: text,
		embed: { title: "What you wrote", description: `\`\`\`\n${safe.slice(0, 4080)}\n\`\`\``, color: COLORS.closed },
	}
}

/** A short answer. It goes in an embed, which has room for lists and never pings. */
export function reply(text: string, buttons: BotButton[] = []): BotMessage {
	return {
		content: "",
		pings: [],
		embed: { description: clipLines(text), color: COLORS.closed },
		rows: buttons.length ? [buttons] : [],
	}
}

export const fingerprint = (message: BotMessage) =>
	createHash("sha256").update(JSON.stringify(message)).digest("hex").slice(0, 32)
