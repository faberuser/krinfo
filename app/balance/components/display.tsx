import { Check } from "lucide-react"
import Image from "next/image"
import { Badge } from "@/components/ui/badge"
import { portrait } from "@/lib/balance/names"
import type { TargetKind } from "@/lib/balance/parse"
import {
	ENVIRONMENTS,
	ENVIRONMENT_LABELS,
	PIPELINE,
	STAGE_LABELS,
	type Stage,
	type TargetView,
	type Verdict,
} from "@/lib/balance/types"
import { cn } from "@/lib/utils"

const STAGE_CLASSES: Record<Stage, string> = {
	review: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
	approved: "bg-blue-500/15 text-blue-800 dark:text-blue-300",
	test: "bg-violet-500/15 text-violet-800 dark:text-violet-300",
	staging: "bg-cyan-500/15 text-cyan-800 dark:text-cyan-300",
	live: "bg-green-500/15 text-green-800 dark:text-green-300",
	closed: "bg-muted text-muted-foreground",
}

export const STAGE_DOTS: Record<Stage, string> = {
	review: "bg-amber-500",
	approved: "bg-blue-500",
	test: "bg-violet-500",
	staging: "bg-cyan-500",
	live: "bg-green-500",
	closed: "bg-muted-foreground",
}

export const KIND_SUFFIX: Record<TargetKind, string> = { hero: "", boss: " (boss)", other: " (other)" }

export function StageBadge({ stage }: { stage: Stage }) {
	return <Badge className={cn("border-transparent", STAGE_CLASSES[stage])}>{STAGE_LABELS[stage]}</Badge>
}

export function Portrait({ kind, name, size = 40 }: { kind: TargetKind; name: string; size?: number }) {
	const src = portrait(kind, name)
	const style = { width: size, height: size }
	if (!src) return <span aria-hidden="true" className="shrink-0 rounded-md bg-muted" style={style} />
	return (
		<Image src={src} alt="" width={size} height={size} className="shrink-0 rounded-md object-cover" style={style} />
	)
}

/** How long ago, with the exact time on hover. */
export function Time({ at }: { at: number }) {
	const iso = new Date(at).toISOString()
	const exact = `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
	const minutes = Math.floor((new Date().getTime() - at) / 60_000)
	const hours = Math.floor(minutes / 60)
	const days = Math.floor(hours / 24)
	const unit = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"} ago`
	const text =
		minutes < 1
			? "just now"
			: hours < 1
				? unit(minutes, "minute")
				: days < 1
					? unit(hours, "hour")
					: days < 14
						? unit(days, "day")
						: iso.slice(0, 10)
	return (
		<time dateTime={iso} title={exact}>
			{text}
		</time>
	)
}

/** Votes to show. Once a revision is approved, its approvers stay listed even if they leave the role. */
export function voters(target: TargetView, verdict: Verdict): string[] {
	return target.votes
		.filter((vote) => vote.verdict === verdict)
		.filter((vote) => vote.counts || (verdict === "approve" && target.status !== "review"))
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

/** One sentence on where a change stands and what it is waiting for. */
export function nextStep(target: TargetView, required: number): string {
	const changes = voters(target, "changes")
	const problems = voters(target, "fail")
	const works = voters(target, "pass")
	const missing = required - voters(target, "approve").length
	switch (target.stage) {
		case "review":
			if (changes.length) return `${changes.join(", ")} asked for changes. It needs a new revision.`
			return `Needs ${missing} more ${missing === 1 ? "approval" : "approvals"}.`
		case "approved":
			return "Approved. Waiting to be built and put on the test server."
		case "test":
			if (problems.length) return `${problems.join(", ")} found a problem in test. It needs a new revision.`
			if (works.length) return `Works for ${works.join(", ")}. Can go to staging.`
			return "On the test server. Waiting for someone to try it."
		case "staging":
			return "On staging. Going live is the last step."
		case "live":
			return "Done. Players have it."
		case "closed":
			return "Closed. Write a new revision to bring it back."
	}
}

/** The way from review to live, with the finished steps ticked. */
export function Progress({ target, required }: { target: TargetView; required: number }) {
	const position = PIPELINE.findIndex(({ stage }) => stage === target.stage)
	const approvals = voters(target, "approve")
	const details: Partial<Record<Stage, string>> = {
		review:
			target.status === "review"
				? `${approvals.length} of ${required} approvals${approvals.length ? `: ${approvals.join(", ")}` : ""}`
				: approvedBy(target),
		test: [
			voters(target, "pass").length && `Works for ${voters(target, "pass").join(", ")}`,
			voters(target, "fail").length && `Problem found by ${voters(target, "fail").join(", ")}`,
		]
			.filter(Boolean)
			.join(". "),
	}
	return (
		<ol className="space-y-3">
			{PIPELINE.map(({ stage }, index) => {
				const current = index === position
				const done = index < position || (current && stage === "live")
				return (
					<li key={stage} aria-current={current ? "step" : undefined} className="flex gap-3 text-sm">
						<span
							aria-hidden="true"
							className={cn(
								"mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-xs",
								done && "border-green-600 bg-green-600 text-white",
								current && !done && "border-primary bg-primary text-primary-foreground",
								!done && !current && "text-muted-foreground",
							)}
						>
							{done ? <Check className="size-3" /> : index + 1}
						</span>
						<div>
							<p className={cn(current ? "font-semibold" : !done && "text-muted-foreground")}>
								{STAGE_LABELS[stage]}
								{done && <span className="sr-only"> (done)</span>}
							</p>
							{details[stage] && <p className="text-muted-foreground">{details[stage]}</p>}
						</div>
					</li>
				)
			})}
		</ol>
	)
}

/** Which revision each server has. */
export function Servers({ target, className }: { target: TargetView; className?: string }) {
	return (
		<dl className={cn("grid grid-cols-3 gap-2 text-center text-sm", className)}>
			{ENVIRONMENTS.map((environment) => {
				const number = target.environments[environment]
				return (
					<div key={environment} className="rounded-md bg-muted/50 px-3 py-1.5">
						<dt className="text-xs text-muted-foreground">{ENVIRONMENT_LABELS[environment]}</dt>
						<dd
							title={number ? undefined : "No revision of this change is on this server"}
							className={cn(
								"font-medium",
								number === null && "font-normal text-muted-foreground",
								number === target.number && "text-green-700 dark:text-green-400",
							)}
						>
							{number ? `r${number}` : "–"}
						</dd>
					</div>
				)
			})}
		</dl>
	)
}

/** What to paste when implementing: the approved text plus the line that names the revision in a commit. */
export function implementationText(targets: TargetView[]): string {
	return targets
		.map((target) => {
			const note = target.note ? ` - ${target.note}` : ""
			const heading = `${target.name}${KIND_SUFFIX[target.kind]} r${target.number}${note}`
			return `${heading}\n${target.body}\n\nProposal: ${target.key}-r${target.number}`
		})
		.join("\n\n----\n\n")
}
