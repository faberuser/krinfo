import { ArrowRight, ChevronRight } from "lucide-react"
import Link from "next/link"
import ChangeText from "@/app/balance/components/change-text"
import { TargetControls } from "@/app/balance/components/controls"
import { Portrait, STAGE_DOTS, Servers, StageBadge } from "@/app/balance/components/display"
import HowItWorks from "@/app/balance/components/how-it-works"
import Nothing from "@/app/balance/components/nothing"
import PickList from "@/app/balance/components/pick-list"
import SearchForm from "@/app/balance/components/search-form"
import Shell from "@/app/balance/components/shell"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { TARGET_KINDS } from "@/lib/balance/parse"
import { balanceStore, requireMember } from "@/lib/balance/session"
import {
	KIND_LABELS,
	KIND_SUFFIX,
	approvedBy,
	canEdit,
	needsRelease,
	needsReview,
	needsRewrite,
	needsTesting,
	nextStep,
	searchTargets,
} from "@/lib/balance/status"
import {
	PIPELINE,
	RELEASE_STAGES,
	STAGE_LABELS,
	type BalanceUser,
	type Stage,
	type TargetView,
} from "@/lib/balance/types"
import { cn } from "@/lib/utils"

/** The steps at the top of the board. Staging and live are one, since one approval covers both. */
const STEPS: { id: string; label: string; hint: string | null; dot: string; stages: Stage[] }[] = [
	...PIPELINE.filter(({ stage }) => !RELEASE_STAGES.includes(stage)).map(({ stage, hint }) => ({
		id: stage,
		label: STAGE_LABELS[stage],
		hint,
		dot: STAGE_DOTS[stage],
		stages: [stage],
	})),
	{ id: "release", label: "Staging and live", hint: null, dot: STAGE_DOTS.live, stages: RELEASE_STAGES },
]

const changes = (count: number) => `${count} ${count === 1 ? "change" : "changes"}`

/** What this person can do right now, most pressing first. */
function tasks(user: BalanceUser, targets: TargetView[], requests: number) {
	const count = (test: (target: TargetView) => boolean) => targets.filter(test).length
	const rewrite = count((target) => needsRewrite(user, target))
	const review = count((target) => needsReview(user, target))
	const test = count((target) => needsTesting(user, target))
	const release = count((target) => needsRelease(user, target))
	const implement = user.role === "owner" ? count((target) => target.stage === "approved") : 0
	const ready = user.role === "owner" ? count((target) => target.stage === "ready") : 0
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
		{ count: release, href: "/balance?show=releasing", text: `${changes(release)} to approve for release` },
		{ count: ready, href: "/balance?show=ready", text: `${changes(ready)} to put on staging` },
		{ count: implement, href: "/balance?show=approved", text: `${changes(implement)} to implement` },
		{ count: test, href: "/balance?show=testing", text: `${changes(test)} to try on the test server` },
	].filter((task) => task.count > 0)
}

function TargetRow({ target, required }: { target: TargetView; required: number }) {
	return (
		<div className="relative grid items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[14rem_1fr_15rem_1rem]">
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
						Revision {target.number} by {target.authorName}
					</p>
				</div>
			</div>
			<p className="text-sm">{nextStep(target, required)}</p>
			<Servers target={target} />
			<ChevronRight aria-hidden="true" className="hidden size-4 text-muted-foreground md:block" />
		</div>
	)
}

/** One change with its whole text, for reading and voting on several in a row. */
function TargetCard({ target, required, user }: { target: TargetView; required: number; user: BalanceUser }) {
	const approved = approvedBy(target)
	const href = `/balance/p/${encodeURIComponent(target.key)}`
	return (
		<article>
			<header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
				<Portrait kind={target.kind} name={target.name} />
				<div>
					<h3 className="font-semibold">
						<Link href={href} className="hover:underline">
							{target.name}
							{KIND_SUFFIX[target.kind]}
						</Link>
					</h3>
					<p className="text-xs text-muted-foreground">
						Revision {target.number} by {target.authorName}
						{target.note && `, ${target.note}`}
					</p>
				</div>
				<div className="ml-auto">
					<StageBadge stage={target.stage} />
				</div>
			</header>
			<div className="grid gap-4 p-4 lg:grid-cols-[1fr_18rem] lg:gap-8">
				<ChangeText text={target.body} />
				<div className="space-y-3 border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
					<div className="text-sm">
						<p className="font-medium">{nextStep(target, required)}</p>
						{approved && <p className="text-muted-foreground">{approved}</p>}
					</div>
					<TargetControls target={target} user={user} />
					<Link href={href} className="block text-sm text-muted-foreground underline">
						Comments, history and editing
					</Link>
				</div>
			</div>
		</article>
	)
}

/** The address of the board with these filters. */
function boardPath(show: string | null, kind: string | null, q: string): string {
	const query = new URLSearchParams({ ...(show && { show }), ...(kind && { kind }), ...(q && { q }) }).toString()
	return query ? `/balance?${query}` : "/balance"
}

interface BoardPageProps {
	searchParams: Promise<{ show?: string | string[]; kind?: string | string[]; q?: string | string[] }>
}

export default async function BoardPage({ searchParams }: BoardPageProps) {
	const { show, kind: askedKind, q: askedText } = await searchParams
	const q = typeof askedText === "string" ? askedText.trim().slice(0, 200) : ""
	const kind = TARGET_KINDS.find((each) => each === askedKind) ?? null
	const user = await requireMember(boardPath(typeof show === "string" ? show : null, kind, q))
	const store = balanceStore()
	const required = store.requiredApprovals()
	const everything = store.targets()
	const matching = searchTargets(everything, q)
	const targets = matching.filter((target) => !kind || target.kind === kind)
	const requests = user.role === "owner" ? store.people(user.id).requests.length : 0

	const personal: Record<string, { label: string; test: (target: TargetView) => boolean }> = {
		mine: { label: "Waiting for your review", test: (target) => needsReview(user, target) },
		testing: { label: "Waiting for you to test", test: (target) => needsTesting(user, target) },
		releasing: { label: "Waiting for your release approval", test: (target) => needsRelease(user, target) },
		rewrite: {
			label: "Yours, waiting for a new revision",
			test: (target) => needsRewrite(user, target),
		},
	}
	const filter =
		typeof show === "string" &&
		(show === "release" || Object.hasOwn(personal, show) || Object.hasOwn(STAGE_LABELS, show))
			? show
			: null
	const shown = STEPS.find((step) => step.id === filter)?.stages.map(String) ?? [filter]
	const groups =
		filter && personal[filter]
			? [{ id: filter, label: personal[filter].label, items: targets.filter(personal[filter].test) }]
			: (Object.keys(STAGE_LABELS) as Stage[])
					.filter((stage) => (filter ? shown.includes(stage) : q || stage !== "closed"))
					.map((stage) => ({
						id: stage as string,
						label: STAGE_LABELS[stage],
						items: targets.filter((target) => target.stage === stage),
					}))
					.filter((group) => (filter && filter !== "release") || group.items.length)
	const nothing = q ? `No changes here match “${q}”.` : "Nothing here right now."
	const todo = tasks(user, everything, requests)
	const closed = targets.filter((target) => target.stage === "closed").length

	if (!everything.length)
		return (
			<Shell user={user} active="/balance" title="Balance board">
				<Nothing text="No balance changes have been proposed yet.">
					{canEdit(user) && (
						<Button asChild>
							<Link href="/balance/new">Propose the first change</Link>
						</Button>
					)}
				</Nothing>
				{requests > 0 && (
					<Button asChild variant="link" className="px-0">
						<Link href="/balance/members">
							{requests} {requests === 1 ? "person is" : "people are"} asking for access
						</Link>
					</Button>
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
			<Card className="gap-3 py-4">
				<CardHeader>
					<CardTitle>
						<h2>{canEdit(user) ? "Your turn" : "Read-only"}</h2>
					</CardTitle>
				</CardHeader>
				<CardContent>
					{todo.length ? (
						<ul className="flex flex-wrap gap-2">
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
						<p className="text-sm text-muted-foreground">
							{canEdit(user)
								? "Nothing is waiting for you."
								: "You can read everything here. To propose, comment or test, ask an owner for editor access."}
						</p>
					)}
				</CardContent>
			</Card>

			<div className="flex flex-wrap items-center gap-2">
				<SearchForm
					q={q}
					placeholder="Search heroes, bosses, artifacts or text"
					keep={{ show: filter, kind }}
				/>
				{q && (
					<Button asChild variant="ghost">
						<Link href={boardPath(filter, kind, "")}>Clear search</Link>
					</Button>
				)}
			</div>

			<nav aria-label="Filter the board" className="space-y-3">
				<ul className="flex flex-wrap gap-1">
					{[null, ...TARGET_KINDS].map((each) => {
						const count = matching.filter((target) => !each || target.kind === each).length
						if (!count && each !== kind) return null
						return (
							<li key={each ?? "all"}>
								<Button asChild size="sm" variant={each === kind ? "secondary" : "ghost"}>
									<Link
										href={boardPath(filter, each, q)}
										aria-current={each === kind ? "true" : undefined}
									>
										{each ? KIND_LABELS[each] : "All"}
										<span className="text-muted-foreground">{count}</span>
									</Link>
								</Button>
							</li>
						)
					})}
				</ul>
				<ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
					{STEPS.map(({ id, label, hint, dot, stages }) => {
						const active = filter === id
						const count = (...of: Stage[]) => targets.filter((target) => of.includes(target.stage)).length
						return (
							<li key={id}>
								<Card
									className={cn(
										"h-full gap-0 py-0 shadow-none hover:bg-accent/50",
										active && "border-primary bg-accent",
									)}
								>
									<Link
										href={boardPath(active ? null : id, kind, q)}
										aria-current={active ? "true" : undefined}
										className="block h-full rounded-xl p-3"
									>
										<span className="flex items-center gap-2 text-sm font-medium">
											<span aria-hidden="true" className={cn("size-2 rounded-full", dot)} />
											{label}
										</span>
										<span className="mt-1 block text-2xl font-semibold">{count(...stages)}</span>
										<span className="text-xs text-muted-foreground">
											{hint ?? `${count("staging")} on staging, ${count("live")} live`}
										</span>
									</Link>
								</Card>
							</li>
						)
					})}
				</ol>
				<div className="flex flex-wrap gap-2 empty:hidden">
					{filter && (
						<Button asChild size="sm" variant="outline">
							<Link href={boardPath(null, kind, q)}>Show all stages</Link>
						</Button>
					)}
					{closed > 0 && !q && filter !== "closed" && (
						<Button asChild size="sm" variant="ghost">
							<Link href={boardPath("closed", kind, q)}>Show {closed} closed</Link>
						</Button>
					)}
				</div>
			</nav>

			{groups.map((group) => {
				const full = Object.hasOwn(personal, group.id)
				return (
					<section key={group.id} aria-labelledby={`group-${group.id}`} className="space-y-2">
						<h2 id={`group-${group.id}`} className="font-semibold">
							{group.label}{" "}
							<span className="font-normal text-muted-foreground">{group.items.length}</span>
						</h2>
						{group.items.length ? (
							<PickList
								user={user}
								label={group.label}
								cards={full}
								items={group.items.map((target) => ({
									target,
									content: full ? (
										<TargetCard target={target} required={required} user={user} />
									) : (
										<TargetRow target={target} required={required} />
									),
								}))}
							/>
						) : (
							<Nothing text={nothing} />
						)}
					</section>
				)
			})}
			{!groups.length && <Nothing text={nothing} />}
			<HowItWorks />
		</Shell>
	)
}
