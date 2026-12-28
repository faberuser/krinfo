import Link from "next/link"
import { Portrait } from "@/app/balance/components/display"
import Bar, { SERIES } from "@/app/balance/usage/components/bar"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { UsageContent, UsageRow } from "@/lib/balance/usage"
import { formatScore, scoreLabel, usagePath, type UsageView } from "@/lib/balance/usage-view"
import { cn } from "@/lib/utils"

interface ContentTableProps {
	content: UsageContent
	/** The heroes to list, in order. */
	rows: UsageRow[]
	view: UsageView
}

/** Who is brought to one content, and what the players with the best scores bring instead. */
export default function ContentTable({ content, rows, view }: ContentTableProps) {
	const { players, topPlayers = 0, measure } = content
	const split = topPlayers > 0
	const topCount = (row: UsageRow) => Math.round(((row.topShare ?? 0) * topPlayers) / 100)
	return (
		<div className="space-y-2">
			{split && (
				<div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
					<span className="flex items-center gap-1.5">
						<span className={cn("size-2.5 rounded-sm", SERIES.all)} /> All {players} players
					</span>
					<span className="flex items-center gap-1.5">
						<span className={cn("size-2.5 rounded-sm", SERIES.top)} /> The {topPlayers} with the best scores
						(top 25%)
					</span>
				</div>
			)}
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead>Hero</TableHead>
						<TableHead className="w-1/2">Players who bring them</TableHead>
						<TableHead className="text-right">{scoreLabel(content)}</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.map((row) => (
						<TableRow key={row.hero} data-state={row.hero === view.hero ? "selected" : undefined}>
							<TableCell>
								<Link
									href={usagePath({ ...view, hero: row.hero })}
									scroll={false}
									aria-current={row.hero === view.hero ? "true" : undefined}
									className="flex items-center gap-2 font-medium hover:underline"
								>
									<Portrait kind="hero" name={row.hero} size={32} />
									{row.hero}
								</Link>
							</TableCell>
							<TableCell className="space-y-0.5">
								<Bar
									share={row.share}
									count={row.players}
									title={`${row.players} of ${players} players`}
								/>
								{split && (
									<Bar
										share={row.topShare ?? 0}
										count={topCount(row)}
										series="top"
										title={`${topCount(row)} of the ${topPlayers} players with the best scores`}
									/>
								)}
							</TableCell>
							<TableCell className="text-right tabular-nums">
								{row.medianScore !== undefined && formatScore(measure, row.medianScore)}
								{row.winRate !== undefined && (
									<span title={`${row.matches} ${measure === "wins" ? "matches" : "battles"}`}>
										{Math.round(row.winRate)}%
									</span>
								)}
								{row.medianScore === undefined && row.winRate === undefined && (
									<span className="text-muted-foreground" title="Too few players">
										–
									</span>
								)}
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	)
}
