import type { TargetKind } from "@/lib/balance/parse"

export const ENVIRONMENTS = ["test", "staging", "live"] as const
export type Environment = (typeof ENVIRONMENTS)[number]
export type Role = "owner" | "approver" | "member"
export type RevisionStatus = "review" | "approved" | "closed"
/** Where the newest revision is: its review status until it is on a server. */
export type Stage = RevisionStatus | Environment
export type Verdict = "approve" | "changes" | "pass" | "fail"

export const STAGE_LABELS: Record<Stage, string> = {
	review: "In review",
	approved: "To implement",
	test: "In test",
	staging: "On staging",
	live: "Live",
	closed: "Closed",
}

/** The normal way through, with what each stage means. */
export const PIPELINE: { stage: Stage; hint: string }[] = [
	{ stage: "review", hint: "Waiting for approvals" },
	{ stage: "approved", hint: "Approved, not built yet" },
	{ stage: "test", hint: "Testers are trying it" },
	{ stage: "staging", hint: "Final check" },
	{ stage: "live", hint: "Players have it" },
]

export const ROLE_LABELS: Record<Role, string> = { owner: "Owner", approver: "Approver", member: "Member" }

export const ENVIRONMENT_LABELS: Record<Environment, string> = { test: "Test", staging: "Staging", live: "Live" }

export const NEXT_ENVIRONMENT: Partial<Record<Stage, Environment>> = {
	approved: "test",
	test: "staging",
	staging: "live",
}

export interface BalanceUser {
	id: string
	name: string
	username: string
	role: Role | null
	/** Turned down or removed by an owner, so no longer an access request. */
	declined: boolean
	/** Whether the Discord bot may ping them. */
	pings: boolean
}

export type NoticeKind = "hello" | "review" | "changes" | "approved" | "test" | "fail" | "staging" | "live"

/** One post by the Discord bot. Its text is made from the board, so it can be kept up to date. */
export interface Notice {
	id: number
	kind: NoticeKind
	actorName: string
	/** The reason given for a change request or a problem. */
	detail: string
	refs: RevisionRef[]
	pings: string[]
	channelId: string | null
	/** Null until the bot has posted it. */
	messageId: string | null
	/** Identifies the text last posted. */
	shown: string | null
}

export interface Vote {
	userId: string
	name: string
	verdict: Verdict
	/** Review votes of people who are no longer approvers don't count. */
	counts: boolean
}

export interface TargetView {
	key: string
	kind: TargetKind
	name: string
	number: number
	stage: Stage
	status: RevisionStatus
	body: string
	note: string
	authorId: string
	authorName: string
	createdAt: number
	roundId: number
	roundTitle: string
	environments: Record<Environment, number | null>
	votes: Vote[]
	/** The owner who approved this revision without the usual approvals. */
	overriddenBy: string | null
}

export interface RevisionView {
	number: number
	status: RevisionStatus
	body: string
	note: string
	authorName: string
	createdAt: number
	roundId: number
	roundTitle: string
}

export interface EventView {
	id: number
	kind: string
	revision: number
	name: string
	detail: string
	createdAt: number
}

export interface RoundView {
	id: number
	title: string
	authorName: string
	createdAt: number
	/** Newest revision of each target within this round. */
	items: RevisionRef[]
}

export interface RevisionRef {
	key: string
	number: number
}
