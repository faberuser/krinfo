import type { DeployedPull } from "@/lib/balance/deployed"
import { BalanceError, isBalanceError } from "@/lib/balance/errors"
import { MINE, NoticeWriter, fingerprint, refusal, reply, type BotMessage } from "@/lib/balance/notices"
import { LIMITS } from "@/lib/balance/parse"
import type { BalanceStore } from "@/lib/balance/store"
import type { Verdict } from "@/lib/balance/types"

const POSTS_PER_CHECK = 10

/** What the Discord bot can ask for. It is trusted to say who pressed a button, and nothing more. */
export type BotRequest =
	| { type: "poll" }
	| { type: "posted"; id: number; channelId: string; messageId: string; shown: string }
	| { type: "failed"; id: number; error: string; drop: boolean }
	| { type: "deployed"; pulls: DeployedPull[] }
	| { type: "board"; userId: string }
	| { type: "ask"; userId: string; id: string }
	| { type: "press"; userId: string; id: string; value?: string; reason?: string }

export interface BotPost {
	id: number
	channelId: string
	/** Set when an earlier post has to be updated instead. */
	messageId: string | null
	shown: string
	message: BotMessage
}

function poll(store: BalanceStore, siteUrl: string): { channelId: string | null; posts: BotPost[] } {
	const notices = store.pollNotices()
	const channelId = store.noticeStatus().channel
	const posts: BotPost[] = []
	if (!channelId || !notices.length) return { channelId, posts }
	const writer = new NoticeWriter(store, siteUrl)
	for (const notice of notices) {
		const message = writer.notice(notice)
		const shown = fingerprint(message)
		if (notice.messageId && notice.shown === shown) continue
		posts.push({
			id: notice.id,
			channelId: notice.channelId ?? channelId,
			messageId: notice.messageId,
			shown,
			message,
		})
	}
	// New posts first: they carry the pings.
	posts.sort((a, b) => Number(a.messageId !== null) - Number(b.messageId !== null) || a.id - b.id)
	return { channelId, posts: posts.slice(0, POSTS_PER_CHECK) }
}

/** The longest text a Discord form takes. */
const FORM_LENGTH = 4000

/** Buttons that need something written first: the form's title and its question. Discord allows 45 characters. */
const FORMS: Record<string, { title: string; question: string }> = {
	changes: { title: "Block until changed", question: "What has to change before this can go ahead?" },
	fail: { title: "Report a problem", question: "What happened in the test?" },
	comment: { title: "Comment", question: "Your comment. It doesn't block anything." },
}

/** Before a form opens: the form, or why this person can't use it. */
function ask(store: BalanceStore, request: BotRequest & { type: "ask" }): object {
	const action = request.id.split(":")[0]
	const role = store.member(request.userId)?.role
	// The answer to pressing it says what to do instead.
	if (!role) return { form: null }
	if (role === "viewer") return { message: refusal("Viewers can only read. Ask an owner for editor access.") }
	if (action === "changes" && role === "member")
		return {
			message: refusal(
				"Only approvers can block a change. Press **Comment** to give feedback, or **Edit** to propose a new revision.",
			),
		}
	if (action === "edit") {
		const [, key = "", number] = /^edit:(.+):(\d+)$/.exec(request.id) ?? []
		const target = store.target(key)
		if (!target) return { message: refusal("That change doesn't exist.") }
		if (target.number !== Number(number))
			return {
				message: refusal(
					`${target.name} is now at r${target.number}, not r${number}. Open the newest one and read it first.`,
				),
			}
		if (target.body.length > FORM_LENGTH)
			return { message: refusal("This text is too long for a Discord form. Edit it on the website.") }
		return {
			form: {
				title: `Edit as revision ${target.number + 1}`,
				question: `Replaces r${target.number}, needs approval again`,
				value: target.body,
			},
		}
	}
	return { form: FORMS[action] ?? null }
}

function press(store: BalanceStore, siteUrl: string, request: BotRequest & { type: "press" }): BotMessage {
	const user = store.member(request.userId)
	if (!user)
		return reply("You're not on the balance team yet. Sign in on the website to ask for access.", [
			{ label: "Open the website", url: `${siteUrl}/balance` },
		])
	const writer = () => new NoticeWriter(store, siteUrl)
	const [, action, rest = ""] = /^(\w+)(?::(.*))?$/.exec(request.id) ?? []
	if (action === "mine") return writer().mine(user)

	if (action === "all" || action === "allgo") {
		const notice = store.notice(Number(rest))
		const refs = notice ? writer().approvable(user, notice) : []
		if (!notice || !refs.length) return reply("None of these changes is waiting for your approval.", [MINE])
		if (action === "all") return writer().confirmAll(notice, refs)
		store.vote(user.id, refs, "approve")
		return writer().voted(user, "approve", refs)
	}

	const [, key, number] = /^(.+):(\d+)$/.exec(action === "view" ? (request.value ?? "") : rest) ?? []
	if (!key) throw new BalanceError("That button no longer works. Use the website instead.")
	const ref = { key, number: Number(number) }
	if (action === "view") return writer().card(user, ref.key, ref.number)
	if (action === "comment") {
		store.comment(user.id, key, request.reason?.slice(0, LIMITS.comment) ?? "")
		return writer().commented(key)
	}
	if (action === "edit") {
		const note = store.target(key)?.note ?? ""
		store.revise(user.id, ref, request.reason ?? "", note)
		return writer().revised(key)
	}
	if (!["approve", "changes", "pass", "fail", "release"].includes(action))
		throw new BalanceError("That button no longer works. Use the website instead.")
	store.vote(user.id, [ref], action as Verdict, request.reason?.slice(0, LIMITS.comment))
	return writer().voted(user, action, [ref])
}

/** Answer the bot, or null for an unknown request. Refusals meant for the person are messages too. */
export function handleBot(store: BalanceStore, siteUrl: string, request: BotRequest): object | null {
	switch (request?.type) {
		case "poll":
			return poll(store, siteUrl)
		case "posted":
			store.noticePosted(request.id, request.channelId, request.messageId, request.shown)
			return {}
		case "failed":
			store.noticeFailed(request.id, request.error, request.drop)
			return {}
		case "deployed":
			return { marked: store.deployedToTest(request.pulls) }
		case "board":
			return { message: store.member(request.userId) ? new NoticeWriter(store, siteUrl).board() : null }
		case "ask":
			return ask(store, request)
		case "press":
			try {
				return { message: press(store, siteUrl, request) }
			} catch (error) {
				if (isBalanceError(error)) return { message: refusal(error.message, request.reason) }
				throw error
			}
		default:
			return null
	}
}
