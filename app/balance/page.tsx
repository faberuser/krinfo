import { ArrowRight, ChevronRight } from "lucide-react"
import Link from "next/link"
import { DeployButton } from "@/app/balance/components/controls"
import CopyButton from "@/app/balance/components/copy-button"
import { Portrait, STAGE_DOTS, Servers } from "@/app/balance/components/display"
import HowItWorks from "@/app/balance/components/how-it-works"
import Shell from "@/app/balance/components/shell"
import { Button } from "@/components/ui/button"
import { balanceStore, requireMember } from "@/lib/balance/session"
import {
	KIND_SUFFIX,
	implementationText,
	needsReview,
	needsRewrite,
	needsTesting,
	nextStep,
} from "@/lib/balance/status"
import {
	NEXT_ENVIRONMENT,
	PIPELINE,
	STAGE_LABELS,
	type BalanceUser,
	type Stage,
	type TargetView,
} from "@/lib/balance/types"
import { cn } from "@/lib/utils"

const changes = (count: number) => `${count} ${count === 1 ? "change" : "changes"}`

/** What this person can do right now, most pressing first. */
function tasks(user: BalanceUser, targets: TargetView[], requests: number) {
	const count = (test: (target: TargetView) => boolean) => targets.filter(test).length
	const rewrite = count((target) => needsRewrite(user, target))
	const review = count((target) => needsReview(user, target))
	const test = count((target) => needsTesting(user, target))
	const implement = user.role === "owner" ? count((target) => target.stage === "approved") : 0
	return [
		{
			count: requests,
			href: "/balance/members",
			text: `${requests} ${requests === 1 ? "person is" : "people are"} asking for access`,
		},
		{
			count: rewrite,
			href: "/balance?show=rewrite",
			text: `${changes(rewrite)} of yours ${rewrite === 1 ? "needs" : "need"} a new revision`,
		},
		{ count: review, href: "/balance?show=mine", text: `${changes(review)} to review` },
		{ count: implement, href: "/balance?show=approved", text: `${changes(implement)} to implement` },
		{ count: test, href: "/balance?show=testing", text: `${changes(test)} to try on the test server` },
	].filter((task) => task.count > 0)
}

function TargetRow({ target, required }: { target: TargetView; required: number }) {
	return (
		<li className="relative grid items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-accent/50 md:grid-cols-[14rem_1fr_15rem_1rem]">
			<div className="flex items-center gap-3">
				<Portrait kind={target.kind} name={target.name} />
				<div className="min-w-0">
					<Link
						href={`/balance/p/${encodeURIComponent(target.key)}`}
						className="font-medium after:absolute after:inset-0"
					>
						{target.name}
						{KIND_SUFFIX[target.kind]}
					</Link>
					<p className="truncate text-xs text-muted-foreground">
						Revision {target.number}, {target.roundTitle}
					</p>
				</div>
			</div>
			<p className="text-sm">{nextStep(target, required)}</p>
			<Servers target={target} />
			<ChevronRight aria-hidden="true" className="hidden size-4 text-muted-foreground md:block" />
		</li>
	)
}

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
	const { show } = await searchParams
	const user = await requireMember(
		typeof show === "string" ? `/balance?show=${encodeURIComponent(show)}` : "/balance",
	)
	const store = balanceStore()
	const required = store.requiredApprovals()
	const targets = store.targets()
	const requests = user.role === "owner" ? store.people(user.id).requests.length : 0

	const personal: Record<string, { label: string; test: (target: TargetView) => boolean }> = {
		mine: { label: "Waiting for your review", test: (target) => needsReview(user, target) },
		testing: { label: "Waiting for you to test", test: (target) => needsTesting(user, target) },
		rewrite: {
			label: "Yours, waiting for a new revision",
			test: (target) => needsRewrite(user, target),
		},
	}
	const filter =
		typeof show === "string" && (Object.hasOwn(personal, show) || Object.hasOwn(STAGE_LABELS, show)) ? show : null
	const groups =
		filter && personal[filter]
			? [{ id: filter, label: personal[filter].label, items: targets.filter(personal[filter].test) }]
			: (Object.keys(STAGE_LABELS) as Stage[])
					.filter((stage) => (filter ? stage === filter : stage !== "closed"))
					.map((stage) => ({
						id: stage as string,
						label: STAGE_LABELS[stage],
						items: targets.filter((target) => target.stage === stage),
					}))
					.filter((group) => filter || group.items.length)
	const todo = tasks(user, targets, requests)
	const closed = targets.filter((target) => target.stage === "closed").length

	if (!targets.length)
		return (
			<Shell user={user} active="/balance" title="Balance board">
				<div className="space-y-4 rounded-lg border border-dashed py-12 text-center">
					<p className="text-muted-foreground">No balance changes have been proposed yet.</p>
					<Button asChild>
						<Link href="/balance/new">Start the first round</Link>
					</Button>
				</div>
				{requests > 0 && (
					<Link href="/balance/members" className="block text-sm underline">
						{requests} {requests === 1 ? "person is" : "people are"} asking for access
					</Link>
				)}
				<HowItWorks open />
			</Shell>
		)

	return (
		<Shell
			user={user}
			active="/balance"
			title="Balance board"
			description="Every balance change, from proposal to live."
		>
			<section aria-labelledby="todo" className="rounded-lg border bg-card p-4">
				<h2 id="todo" className="font-semibold">
					Your turn
				</h2>
				{todo.length ? (
					<ul className="mt-3 flex flex-wrap gap-2">
						{todo.map((task) => (
							<li key={task.href}>
								<Button asChild variant="outline" size="sm">
									<Link href={task.href}>
										{task.text}
										<ArrowRight />
									</Link>
								</Button>
							</li>
						))}
					</ul>
				) : (
					<p className="mt-1 text-sm text-muted-foreground">Nothing is waiting for you.</p>
				)}
			</section>

			<nav aria-label="Filter by stage" className="space-y-3">
				<ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
					{PIPELINE.map(({ stage, hint }) => {
						const active = filter === stage
						return (
							<li key={stage}>
								<Link
									href={active ? "/balance" : `/balance?show=${stage}`}
									aria-current={active ? "true" : undefined}
									className={cn(
										"block h-full rounded-lg border p-3 hover:bg-accent/50",
										active && "border-primary bg-accent",
									)}
								>
									<span className="flex items-center gap-2 text-sm font-medium">
										<span
											aria-hidden="true"
											className={cn("size-2 rounded-full", STAGE_DOTS[stage])}
										/>
										{STAGE_LABELS[stage]}
									</span>
									<span className="mt-1 block text-2xl font-semibold">
										{targets.filter((target) => target.stage === stage).length}
									</span>
									<span className="text-xs text-muted-foreground">{hint}</span>
								</Link>
							</li>
						)
					})}
				</ol>
				<p className="flex flex-wrap gap-4 text-sm">
					{filter && (
						<Link href="/balance" className="underline">
							Show all changes
						</Link>
					)}
					{closed > 0 && filter !== "closed" && (
						<Link href="/balance?show=closed" className="text-muted-foreground underline">
							Show {closed} closed
						</Link>
					)}
				</p>
			</nav>

			{groups.map((group) => {
				const next = NEXT_ENVIRONMENT[group.id as Stage]
				return (
					<section key={group.id} aria-labelledby={`group-${group.id}`} className="space-y-2">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 id={`group-${group.id}`} className="font-semibold">
								{group.label}{" "}
								<span className="font-normal text-muted-foreground">{group.items.length}</span>
							</h2>
							{group.items.length > 0 && (
								<div className="flex flex-wrap gap-2">
									{group.id === "approved" && (
										<CopyButton text={implementationText(group.items)}>
											Copy all to implement
										</CopyButton>
									)}
									{filter && user.role === "owner" && next && (
										<DeployButton targets={group.items} environment={next} />
									)}
								</div>
							)}
						</div>
						{group.items.length ? (
							<ul className="divide-y overflow-hidden rounded-lg border">
								{group.items.map((target) => (
									<TargetRow key={target.key} target={target} required={required} />
								))}
							</ul>
						) : (
							<p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
								Nothing here right now.
							</p>
						)}
					</section>
				)
			})}
			<HowItWorks />
		</Shell>
	)
}
