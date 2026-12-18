import Link from "next/link"
import { STAGE_DOTS, Time } from "@/app/balance/components/display"
import Shell from "@/app/balance/components/shell"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { STAGE_LABELS, type Stage } from "@/lib/balance/types"
import { cn } from "@/lib/utils"

export default async function RoundsPage() {
	const user = await requireMember("/balance/rounds")
	const store = balanceStore()
	const targets = store.targets()
	const rounds = store.rounds()
	return (
		<Shell
			user={user}
			active="/balance/rounds"
			title="Rounds"
			description="A round is one batch of changes proposed together, like one Discord post."
		>
			{rounds.length === 0 && (
				<p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
					No rounds yet.
				</p>
			)}
			<ul className="space-y-3">
				{rounds.map((round) => {
					const current = targets.filter((target) => target.roundId === round.id)
					const replaced = round.items.length - current.length
					const counts = (Object.keys(STAGE_LABELS) as Stage[])
						.map((stage) => ({ stage, count: current.filter((target) => target.stage === stage).length }))
						.filter(({ count }) => count)
					return (
						<li
							key={round.id}
							className="relative space-y-3 rounded-lg border bg-card p-4 hover:bg-accent/50"
						>
							<div className="flex flex-wrap items-baseline justify-between gap-2">
								<Link
									href={`/balance/rounds/${round.id}`}
									className="font-semibold after:absolute after:inset-0"
								>
									{round.title}
								</Link>
								<p className="text-sm text-muted-foreground">
									{round.items.length} {round.items.length === 1 ? "change" : "changes"} by{" "}
									{round.authorName}, <Time at={round.createdAt} />
								</p>
							</div>
							<div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
								{counts.map(({ stage, count }) => (
									<span key={stage} className={STAGE_DOTS[stage]} style={{ flexGrow: count }} />
								))}
								{replaced > 0 && <span className="bg-muted" style={{ flexGrow: replaced }} />}
							</div>
							<ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
								{counts.map(({ stage, count }) => (
									<li key={stage} className="flex items-center gap-1.5">
										<span
											aria-hidden="true"
											className={cn("size-2 rounded-full", STAGE_DOTS[stage])}
										/>
										{count} {STAGE_LABELS[stage].toLowerCase()}
									</li>
								))}
								{replaced > 0 && <li>{replaced} replaced by a later round</li>}
							</ul>
						</li>
					)
				})}
			</ul>
		</Shell>
	)
}
