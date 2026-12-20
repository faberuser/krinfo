import { Plus } from "lucide-react"
import Link from "next/link"
import EntrySummary from "@/app/balance/data/components/entry-summary"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { dataPath } from "@/lib/balance/data"
import { balanceStore } from "@/lib/balance/session"
import { canEdit } from "@/lib/balance/status"
import type { BalanceUser, TargetView } from "@/lib/balance/types"

const SHOWN = 5

/** The entries of the Data tab about a proposal's hero or boss. */
export default function DataAbout({ target, user }: { target: TargetView; user: BalanceUser }) {
	const store = balanceStore().data
	const entries = store.about(target.key)
	const folders = store.folders()
	if (!entries.length && !canEdit(user)) return null
	return (
		<section className="space-y-2">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="font-semibold">
					Data about {target.name}{" "}
					{entries.length > 0 && <span className="font-normal text-muted-foreground">{entries.length}</span>}
				</h2>
				{canEdit(user) && (
					<Button asChild size="sm" variant="outline">
						<Link href={`/balance/data/new?subject=${encodeURIComponent(target.key)}`}>
							<Plus />
							Add data
						</Link>
					</Button>
				)}
			</div>
			{entries.length > 0 ? (
				<Card className="gap-0 overflow-hidden py-0 shadow-none">
					<ul className="divide-y">
						{entries.slice(0, SHOWN).map((entry) => (
							<li key={entry.id} className="hover:bg-accent/50">
								<EntrySummary entry={entry} folders={folders} view="list" />
							</li>
						))}
					</ul>
				</Card>
			) : (
				<p className="text-sm text-muted-foreground">
					Nothing yet. Test results and screenshots help people decide.
				</p>
			)}
			{entries.length > SHOWN && (
				<Button asChild variant="link" className="px-0">
					<Link href={dataPath({ subject: target.key })}>Show all {entries.length}</Link>
				</Button>
			)}
		</section>
	)
}
