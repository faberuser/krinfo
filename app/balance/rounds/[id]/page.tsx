import Link from "next/link"
import { notFound } from "next/navigation"
import ChangeText from "@/app/balance/components/change-text"
import { ApproveAllButton, DeployButton, OverrideButton, TargetControls } from "@/app/balance/components/controls"
import CopyButton from "@/app/balance/components/copy-button"
import { Portrait, Servers, StageBadge, Time } from "@/app/balance/components/display"
import Shell from "@/app/balance/components/shell"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { KIND_SUFFIX, approvedBy, implementationText, needsReview, nextStep } from "@/lib/balance/status"
import { NEXT_ENVIRONMENT, type Stage } from "@/lib/balance/types"

export default async function RoundPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params
	const user = await requireMember(`/balance/rounds/${id}`)
	const store = balanceStore()
	const round = store.rounds().find((item) => String(item.id) === id)
	if (!round) notFound()
	const required = store.requiredApprovals()
	const targets = new Map(store.targets().map((target) => [target.key, target]))
	const inRound = round.items.map((item) => ({ ...item, target: targets.get(item.key)! }))
	const current = inRound.map(({ target }) => target).filter((target) => target.roundId === round.id)
	const replaced = inRound.filter(({ target }) => target.roundId !== round.id)
	const toReview = current.filter((target) => needsReview(user, target))
	const toOverride = user.role === "owner" ? current.filter((target) => target.stage === "review") : []
	const toImplement = current.filter((target) => target.stage === "approved")
	const toMark =
		user.role === "owner"
			? (Object.keys(NEXT_ENVIRONMENT) as Stage[])
					.map((stage) => ({ stage, items: current.filter((target) => target.stage === stage) }))
					.filter(({ items }) => items.length > 1)
			: []

	return (
		<Shell
			user={user}
			active="/balance/rounds"
			title={round.title}
			path={`/balance/rounds/${round.id}`}
			description={
				<>
					{round.items.length} {round.items.length === 1 ? "change" : "changes"} proposed by{" "}
					{round.authorName}, <Time at={round.createdAt} />
				</>
			}
		>
			{(toReview.length > 1 || toOverride.length > 1 || toImplement.length > 1 || toMark.length > 0) && (
				<section aria-label="Do several at once" className="rounded-lg border bg-card p-4">
					<h2 className="text-sm font-semibold">Do several at once</h2>
					<div className="mt-3 flex flex-wrap items-start gap-2">
						{toReview.length > 1 && <ApproveAllButton targets={toReview} />}
						{toOverride.length > 1 && <OverrideButton targets={toOverride} />}
						{toImplement.length > 1 && (
							<CopyButton text={implementationText(toImplement)}>Copy all to implement</CopyButton>
						)}
						{toMark.map(({ stage, items }) => (
							<DeployButton key={stage} targets={items} environment={NEXT_ENVIRONMENT[stage]!} />
						))}
					</div>
				</section>
			)}

			{current.length > 4 && (
				<nav aria-label="Changes in this round" className="flex flex-wrap gap-2">
					{current.map((target) => (
						<a
							key={target.key}
							href={`#${target.key}`}
							className="flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm hover:bg-accent"
						>
							<Portrait kind={target.kind} name={target.name} size={24} />
							{target.name}
						</a>
					))}
				</nav>
			)}

			{current.map((target) => {
				const approved = approvedBy(target)
				return (
					<article key={target.key} id={target.key} className="scroll-mt-4 rounded-lg border bg-card">
						<header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
							<Portrait kind={target.kind} name={target.name} />
							<div>
								<h2 className="font-semibold">
									<Link
										href={`/balance/p/${encodeURIComponent(target.key)}`}
										className="hover:underline"
									>
										{target.name}
										{KIND_SUFFIX[target.kind]}
									</Link>
								</h2>
								<p className="text-xs text-muted-foreground">
									Revision {target.number}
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
								<Servers target={target} />
								<Link
									href={`/balance/p/${encodeURIComponent(target.key)}`}
									className="block text-sm text-muted-foreground underline"
								>
									Comments, history and editing
								</Link>
							</div>
						</div>
					</article>
				)
			})}
			{replaced.length > 0 && (
				<section className="space-y-2">
					<h2 className="font-semibold">Replaced by a later round</h2>
					<ul className="space-y-1 text-sm">
						{replaced.map(({ key, number, target }) => (
							<li key={key}>
								<Link href={`/balance/p/${encodeURIComponent(key)}`} className="underline">
									{target.name}
								</Link>{" "}
								<span className="text-muted-foreground">
									was r{number} here and is now r{target.number}
								</span>
							</li>
						))}
					</ul>
				</section>
			)}
		</Shell>
	)
}
