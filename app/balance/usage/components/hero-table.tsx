import Link from "next/link"
import { Portrait } from "@/app/balance/components/display"
import Bar from "@/app/balance/usage/components/bar"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Usage, UsageHero } from "@/lib/balance/usage"
import { soulShare, usagePath, usedShare, type UsageView } from "@/lib/balance/usage-view"

interface HeroTableProps {
	usage: Usage
	/** The heroes to list, in order. */
	rows: UsageHero[]
	view: UsageView
}

/** Every hero: how many have and built them, against how many bring them where scores count. */
export default function HeroTable({ usage, rows, view }: HeroTableProps) {
	const level = `level ${usage.minLevel} T${usage.minTranscend}`
	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>Hero</TableHead>
					<TableHead className="text-right">Owned</TableHead>
					<TableHead className="text-right capitalize">{level}</TableHead>
					<TableHead className="w-1/4">
						Used in recorded PvE content
						<div className="text-xs font-normal text-muted-foreground">of those at {level}</div>
					</TableHead>
					<TableHead className="w-1/4">
						Soul Weapon advancement 2
						<div className="text-xs font-normal text-muted-foreground">of those at {level}</div>
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{rows.map((row) => {
					const { hero, owned, built, used, sw2 } = row
					return (
						<TableRow key={hero} data-state={hero === view.hero ? "selected" : undefined}>
							<TableCell>
								<Link
									href={usagePath({ ...view, hero })}
									scroll={false}
									aria-current={hero === view.hero ? "true" : undefined}
									className="flex items-center gap-2 font-medium hover:underline"
								>
									<Portrait kind="hero" name={hero} size={32} />
									{hero}
								</Link>
							</TableCell>
							<TableCell className="text-right tabular-nums">{owned}</TableCell>
							<TableCell className="text-right tabular-nums">{built}</TableCell>
							<TableCell>
								<Bar
									share={usedShare(row)}
									count={used}
									title={`${used} of ${built} players with them at ${level}`}
								/>
							</TableCell>
							<TableCell>
								<Bar
									share={soulShare(row)}
									count={sw2}
									title={`${sw2} of ${built} players with them at ${level}`}
								/>
							</TableCell>
						</TableRow>
					)
				})}
			</TableBody>
		</Table>
	)
}
