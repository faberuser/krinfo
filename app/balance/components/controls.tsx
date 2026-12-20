import { Check, MessageSquareWarning } from "lucide-react"
import ActionForm from "@/app/balance/components/action-form"
import { Button } from "@/components/ui/button"
import { closeAction, deployAction, overrideAction, undeployAction, voteAction } from "@/lib/balance/actions"
import { canEdit, canRelease, canReview, mayRelease } from "@/lib/balance/status"
import {
	ENVIRONMENTS,
	ENVIRONMENT_LABELS,
	NEXT_ENVIRONMENT,
	type BalanceUser,
	type Environment,
	type TargetView,
	type Verdict,
} from "@/lib/balance/types"

// These only decide which buttons to show. The store checks every action again.

export const refs = (targets: TargetView[]) => JSON.stringify(targets.map(({ key, number }) => ({ key, number })))

const names = (targets: TargetView[]) => targets.map((target) => `${target.name} r${target.number}`).join(", ")

function VoteButtons({ target, user, testing }: { target: TargetView; user: BalanceUser; testing: boolean }) {
	const mine = (verdict: Verdict) => target.votes.some((vote) => vote.userId === user.id && vote.verdict === verdict)
	const ref = refs([target])
	const good = testing
		? { verdict: "pass" as const, label: "Works in test", said: "You said this works in test." }
		: { verdict: "approve" as const, label: "Approve", said: "You approved this." }
	const bad = testing
		? { verdict: "fail" as const, label: "Found a problem", said: "You reported a problem." }
		: { verdict: "changes" as const, label: "Block until changed", said: "You blocked this until it's changed." }
	return (
		<div className="space-y-2">
			{(mine(good.verdict) || mine(bad.verdict)) && (
				<p className="text-sm text-muted-foreground">
					{mine(good.verdict) ? good.said : bad.said} You can still change your answer.
				</p>
			)}
			<div className="flex flex-wrap gap-2">
				{!mine(good.verdict) && (
					<ActionForm action={voteAction} fields={{ refs: ref, verdict: good.verdict }}>
						<Button size="sm">
							<Check />
							{good.label}
						</Button>
					</ActionForm>
				)}
				{!mine(bad.verdict) && (
					<ActionForm
						action={voteAction}
						fields={{ refs: ref, verdict: bad.verdict }}
						ask={{
							title: testing
								? `What's wrong with ${target.name} r${target.number}?`
								: `What should change in ${target.name} r${target.number}?`,
							description: testing
								? "Everyone on the team can read this. The change then needs a new revision."
								: "This blocks the revision until a new one is written or you approve it. The author is told why. To only say something, leave a comment instead.",
							confirm: bad.label,
							reason: testing ? "What happened in the test?" : "What should be different?",
						}}
					>
						<Button size="sm" variant="outline">
							<MessageSquareWarning />
							{bad.label}
						</Button>
					</ActionForm>
				)}
			</div>
		</div>
	)
}

export function TargetControls({ target, user }: { target: TargetView; user: BalanceUser }) {
	const next = NEXT_ENVIRONMENT[target.stage]
	if (!canEdit(user)) return null
	const beforeServer = target.stage === "review" || target.stage === "approved"
	return (
		<div className="space-y-3 empty:hidden">
			{canReview(user, target) && <VoteButtons target={target} user={user} testing={false} />}
			{target.stage === "review" && target.authorId === user.id && user.role === "member" && (
				<p className="text-sm text-muted-foreground">You wrote this revision. Approvers review it.</p>
			)}
			{target.stage === "review" && target.authorId !== user.id && user.role === "member" && (
				<p className="text-sm text-muted-foreground">
					Only approvers can approve. You can leave a comment, or edit the text to propose a new revision.
				</p>
			)}
			{target.environments.test === target.number && target.stage !== "live" && (
				<VoteButtons target={target} user={user} testing />
			)}
			{canRelease(user, target) &&
				(target.votes.some((vote) => vote.userId === user.id && vote.verdict === "release") ? (
					<p className="text-sm text-muted-foreground">
						You approved this for release. To take that back, report a problem.
					</p>
				) : (
					<ReleaseButton targets={[target]} />
				))}
			{user.role === "owner" && (target.stage === "review" || target.stage === "test") && (
				<OverrideButton targets={[target]} />
			)}
			{user.role === "owner" && next && <DeployButton targets={[target]} environment={next} />}
			{beforeServer && (user.role === "owner" || target.authorId === user.id) && (
				<ActionForm
					action={closeAction}
					fields={{ refs: refs([target]) }}
					ask={{
						title: `Close ${target.name} r${target.number}?`,
						description:
							"Use this when the change isn't wanted any more. It can only come back as a new revision.",
						confirm: "Close proposal",
					}}
				>
					<Button size="sm" variant="ghost" className="text-muted-foreground">
						Close proposal
					</Button>
				</ActionForm>
			)}
		</div>
	)
}

export function ApproveButton({ targets }: { targets: TargetView[] }) {
	return (
		<ActionForm
			action={voteAction}
			fields={{ refs: refs(targets), verdict: "approve" }}
			ask={{
				title: `Approve ${targets.length} ${targets.length === 1 ? "change" : "changes"}?`,
				description: `You're approving ${names(targets)}.`,
				confirm: `Approve ${targets.length}`,
			}}
		>
			<Button size="sm">
				<Check />
				{`Approve ${targets.length}`}
			</Button>
		</ActionForm>
	)
}

/** The second approval, after testing: it covers staging and live. */
export function ReleaseButton({ targets }: { targets: TargetView[] }) {
	const many = targets.length > 1
	return (
		<ActionForm
			action={voteAction}
			fields={{ refs: refs(targets), verdict: "release" }}
			ask={{
				title: many
					? `Approve ${targets.length} changes for release?`
					: `Approve ${names(targets)} for release?`,
				description: `With enough approvals, ${many ? "they" : "it"} can go to staging and then live. If something still needs adjusting, write a new revision instead.${many ? ` Included: ${names(targets)}.` : ""}`,
				confirm: "Approve for release",
			}}
		>
			<Button size="sm">
				<Check />
				{many ? `Approve ${targets.length} for release` : "Approve for release"}
			</Button>
		</ActionForm>
	)
}

export function WorksButton({ targets }: { targets: TargetView[] }) {
	return (
		<ActionForm
			action={voteAction}
			fields={{ refs: refs(targets), verdict: "pass" }}
			ask={{
				title: `Say that ${targets.length} ${targets.length === 1 ? "change works" : "changes work"} in test?`,
				description: `You tried ${names(targets)} on the test server and found no problem.`,
				confirm: targets.length === 1 ? "It works" : "They work",
			}}
		>
			<Button size="sm">
				<Check />
				{targets.length === 1 ? "1 works in test" : `${targets.length} work in test`}
			</Button>
		</ActionForm>
	)
}

/** Owners only: skip the remaining approvals of the review or the release. All must be at the same step. */
export function OverrideButton({ targets }: { targets: TargetView[] }) {
	const many = targets.length > 1
	const release = targets[0].stage === "test"
	const what = release ? "release approval" : "approval"
	return (
		<ActionForm
			action={overrideAction}
			fields={{ refs: refs(targets) }}
			ask={{
				title: many
					? `Override ${what} for ${targets.length} changes?`
					: `Override ${what} for ${names(targets)}?`,
				description: `This approves ${many ? names(targets) : "it"}${release ? " for staging and live" : ""} right away, even if approvals are missing or someone ${release ? "found a problem" : "asked for changes"}. The history shows that you did this.`,
				confirm: "Override and approve",
			}}
		>
			<Button size="sm" variant="secondary">
				{many ? `Override ${what} for ${targets.length}` : `Override ${what}`}
			</Button>
		</ActionForm>
	)
}

export function DeployButton({ targets, environment }: { targets: TargetView[]; environment: Environment }) {
	const place = environment === "live" ? "live" : `on ${ENVIRONMENT_LABELS[environment].toLowerCase()}`
	const many = targets.length > 1
	return (
		<ActionForm
			action={deployAction}
			fields={{ refs: refs(targets), environment }}
			ask={{
				title: many ? `Mark ${targets.length} changes as ${place}?` : `Mark ${names(targets)} as ${place}?`,
				description: `This only updates the board, it doesn't deploy anything. Do it once the ${environment} server has the change.${many ? ` Included: ${names(targets)}.` : ""}`,
				confirm: `Mark as ${place}`,
			}}
		>
			<Button size="sm" variant="secondary">
				{many ? `Mark ${targets.length} as ${place}` : `Mark as ${place}`}
			</Button>
		</ActionForm>
	)
}

/** Owner corrections: mark any server out of order, or undo a mark made by mistake. */
export function ServerCorrections({ target }: { target: TargetView }) {
	return (
		<div className="space-y-2">
			{ENVIRONMENTS.map((environment) => {
				const number = target.environments[environment]
				const label = ENVIRONMENT_LABELS[environment].toLowerCase()
				return (
					<div key={environment} className="flex flex-wrap gap-2 empty:hidden">
						{target.status === "approved" &&
							number !== target.number &&
							(environment === "test" || mayRelease(target)) && (
								<ActionForm action={deployAction} fields={{ refs: refs([target]), environment }}>
									<Button size="sm" variant="outline">{`Mark r${target.number} on ${label}`}</Button>
								</ActionForm>
							)}
						{number !== null && (
							<ActionForm
								action={undeployAction}
								fields={{ refs: JSON.stringify([{ key: target.key, number }]), environment }}
								ask={{
									title: `Undo r${number} on ${label}?`,
									description: `The board goes back to the revision that was marked on ${label} before it.`,
									confirm: "Undo",
								}}
							>
								<Button size="sm" variant="ghost">{`Undo r${number} on ${label}`}</Button>
							</ActionForm>
						)}
					</div>
				)
			})}
		</div>
	)
}
