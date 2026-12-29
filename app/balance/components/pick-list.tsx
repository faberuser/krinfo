"use client"

import { useState, type ReactNode } from "react"
import {
	ApproveButton,
	DeployButton,
	OverrideButton,
	ReleaseButton,
	WorksButton,
} from "@/app/balance/components/controls"
import CopyButton from "@/app/balance/components/copy-button"
import { useTimeZone } from "@/app/balance/components/use-time-zone"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
	KIND_SUFFIX,
	byReleaseDay,
	implementationText,
	needsRelease,
	needsReview,
	needsTesting,
} from "@/lib/balance/status"
import { NEXT_ENVIRONMENT, type BalanceUser, type TargetView } from "@/lib/balance/types"
import { cn } from "@/lib/utils"

interface PickItem {
	target: TargetView
	content: ReactNode
}

interface PickListProps {
	user: BalanceUser
	/** Names the list for the "select all" box. */
	label: string
	items: PickItem[]
	/** A separate card for each change, instead of one list with lines. */
	cards?: boolean
	/** Under a heading for each day the changes were marked on staging or live. */
	byDay?: boolean
}

// A new revision has to be picked again, since it may say something else.
const id = (target: TargetView) => `${target.key}:${target.number}`

/** A list of changes where some can be picked, so each can move on without waiting for the others. */
export default function PickList({ user, label, items, cards, byDay }: PickListProps) {
	const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
	const timeZone = useTimeZone()
	const sections = byDay ? byReleaseDay(items, timeZone) : [{ title: undefined, items }]
	const owner = user.role === "owner"
	const pickable = items
		.map(({ target }) => target)
		.filter(
			(target) =>
				needsReview(user, target) ||
				needsTesting(user, target) ||
				needsRelease(user, target) ||
				target.stage === "approved" ||
				(owner && (target.stage === "review" || target.stage === "test" || NEXT_ENVIRONMENT[target.stage])),
		)
	const chosen = pickable.filter((target) => picked.has(id(target)))
	const toReview = chosen.filter((target) => needsReview(user, target))
	const toTest = chosen.filter((target) => needsTesting(user, target))
	const toRelease = chosen.filter((target) => needsRelease(user, target))
	const inTest = chosen.filter((target) => target.stage === "test")
	const inReview = chosen.filter((target) => target.stage === "review")
	const approved = chosen.filter((target) => target.stage === "approved")
	const stages = new Set(chosen.map((target) => target.stage))
	const next = stages.size === 1 ? NEXT_ENVIRONMENT[chosen[0].stage] : undefined
	const all = chosen.length > 0 && chosen.length === pickable.length

	function toggle(target: TargetView) {
		const changed = new Set(picked)
		if (!changed.delete(id(target))) changed.add(id(target))
		setPicked(changed)
	}

	const highlight = (target: TargetView) => picked.has(id(target)) && "bg-accent/40"
	const row = ({ target, content }: PickItem) => (
		<div className="flex items-start">
			{pickable.length > 0 && (
				<Label className={cn("shrink-0 cursor-pointer pl-4", cards ? "pt-6" : "self-center py-5")}>
					{pickable.includes(target) ? (
						<Checkbox
							checked={picked.has(id(target))}
							onCheckedChange={() => toggle(target)}
							aria-label={`Select ${target.name}${KIND_SUFFIX[target.kind]}`}
						/>
					) : (
						<span aria-hidden="true" className="size-4" />
					)}
				</Label>
			)}
			<div className="min-w-0 flex-1">{content}</div>
		</div>
	)

	return (
		<div className="space-y-2">
			{pickable.length > 0 && (
				<Card
					className={cn(
						"min-h-12 flex-row flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm",
						chosen.length > 0 ? "sticky top-2 z-20 shadow-lg" : "shadow-none",
					)}
				>
					<Label className="cursor-pointer gap-3 font-normal">
						<Checkbox
							checked={all || (chosen.length > 0 && "indeterminate")}
							onCheckedChange={() => setPicked(new Set(all ? [] : pickable.map(id)))}
							aria-label={`Select all: ${label}`}
						/>
						<span className={cn(!chosen.length && "text-muted-foreground")}>
							{chosen.length ? `${chosen.length} selected` : "Select all, or tick the ones you want"}
						</span>
					</Label>
					{chosen.length > 0 && (
						<div className="flex flex-wrap items-start gap-2">
							{toReview.length > 0 && <ApproveButton targets={toReview} />}
							{toTest.length > 0 && <WorksButton targets={toTest} />}
							{toRelease.length > 0 && <ReleaseButton targets={toRelease} />}
							{owner && inTest.length > 0 && <OverrideButton targets={inTest} />}
							{owner && inReview.length > 0 && <OverrideButton targets={inReview} />}
							{approved.length > 0 && (
								<CopyButton text={implementationText(approved)}>
									{`Copy ${approved.length} to implement`}
								</CopyButton>
							)}
							{owner && next && <DeployButton targets={chosen} environment={next} />}
						</div>
					)}
				</Card>
			)}
			{sections.map(({ title, items }, index) => (
				<div key={title ?? index} className="space-y-2">
					{title && (
						<h3 className="pt-2 text-sm font-medium">
							{title} <span className="font-normal text-muted-foreground">{items.length}</span>
						</h3>
					)}
					{cards ? (
						<ul className="space-y-4">
							{items.map((item) => (
								<li key={item.target.key}>
									<Card className={cn("gap-0 overflow-hidden py-0", highlight(item.target))}>
										{row(item)}
									</Card>
								</li>
							))}
						</ul>
					) : (
						<Card className="gap-0 overflow-hidden py-0 shadow-none">
							<ul className="divide-y">
								{items.map((item) => (
									<li
										key={item.target.key}
										className={cn("hover:bg-accent/50", highlight(item.target))}
									>
										{row(item)}
									</li>
								))}
							</ul>
						</Card>
					)}
				</div>
			))}
		</div>
	)
}
