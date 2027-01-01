import type { DataImage } from "@/lib/balance/data"
import type { TargetKind } from "@/lib/balance/parse"

export const ENVIRONMENTS = ["test", "staging", "live"] as const
export type Environment = (typeof ENVIRONMENTS)[number]
/** "member" is shown as Editor. A viewer can only read. */
export type Role = "owner" | "approver" | "member" | "viewer"
/** The roles an owner can give. Owners themselves are set in the server's configuration. */
export const GIVEN_ROLES = ["viewer", "member", "approver"] as const
export type GivenRole = (typeof GIVEN_ROLES)[number]
export type RevisionStatus = "review" | "approved" | "closed"
/**
 * Where the newest revision is: its review status until it is on a server. "ready" is on the test
 * server and approved for release, which covers staging and live.
 */
export type Stage = RevisionStatus | Environment | "ready"
/** "approve" lets a revision be built and tested, "release" lets a tested one go further. */
export type Verdict = "approve" | "changes" | "pass" | "fail" | "release"

export const STAGE_LABELS: Record<Stage, string> = {
	review: "In review",
	approved: "To implement",
	test: "In test",
	ready: "Ready for release",
	staging: "On staging",
	live: "Live",
	closed: "Closed",
}

/** The normal way through, with what each stage means. */
export const PIPELINE: { stage: Stage; hint: string }[] = [
	{ stage: "review", hint: "Waiting for approvals" },
	{ stage: "approved", hint: "Approved, not built yet" },
	{ stage: "test", hint: "Needs testing and a second approval" },
	{ stage: "ready", hint: "Approved, not on staging yet" },
	{ stage: "staging", hint: "Final check" },
	{ stage: "live", hint: "Players have it" },
]

/** Staging and live go together: one approval covers both. */
export const RELEASE_STAGES: Stage[] = ["staging", "live"]

export const ROLE_LABELS: Record<Role, string> = {
	owner: "Owner",
	approver: "Approver",
	member: "Editor",
	viewer: "Viewer",
}

export const ENVIRONMENT_LABELS: Record<Environment, string> = { test: "Test", staging: "Staging", live: "Live" }

export const NEXT_ENVIRONMENT: Partial<Record<Stage, Environment>> = {
	approved: "test",
	ready: "staging",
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

export type NoticeKind =
	"hello" | "review" | "changes" | "approved" | "test" | "fail" | "tested" | "ready" | "staging" | "live"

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
	environments: Record<Environment, number | null>
	/** When it reached the stage it is in. Going back a stage brings back that stage's earlier time. */
	stageAt: number | null
	votes: Vote[]
	/** The owner who approved this revision without the usual approvals. */
	overriddenBy: string | null
	/** Approved to go to staging and live. */
	released: boolean
	/** The owner who approved the release without the usual approvals. */
	releaseOverriddenBy: string | null
}

export interface RevisionView {
	number: number
	status: RevisionStatus
	body: string
	note: string
	authorName: string
	createdAt: number
}

export interface EventView {
	id: number
	kind: string
	revision: number
	name: string
	detail: string
	images: DataImage[]
	createdAt: number
}

export interface RevisionRef {
	key: string
	number: number
}
