import type { UsageContent, UsagePlayer } from "@/lib/balance/usage"
import { formatScore } from "@/lib/balance/usage-view"
import { cn } from "@/lib/utils"

/** Players listed before the rest are folded away. */
const FIRST = 20

const STARS = [0, 1, 2, 3, 4, 5]
const HEAD = "py-1 pr-2 text-left font-normal text-muted-foreground"

/** How many players have the Unique Weapon and each Unique Treasure at each star. */
export function HeroStars({ list }: { list: UsagePlayer[] }) {
	const rows = [
		{ name: "UW", stars: list.map(({ uw }) => uw) },
		...[0, 1, 2, 3].map((index) => ({ name: `UT${index + 1}`, stars: list.map(({ ut }) => ut?.[index]) })),
	]
	if (!rows.some(({ stars }) => stars.some((star) => star != null))) return null
	return (
		<section className="space-y-1.5">
			<h4 className="text-sm font-medium">Unique Weapon and Treasure stars</h4>
			<table className="w-full text-xs tabular-nums">
				<thead>
					<tr>
						<th className={HEAD}>Players at</th>
						{STARS.map((star) => (
							<th key={star} className={cn(HEAD, "text-right")}>
								{star}★
							</th>
						))}
						<th className={cn(HEAD, "text-right")}>Not worn</th>
					</tr>
				</thead>
				<tbody>
					{rows.map(({ name, stars }) => (
						<tr key={name} className="border-t">
							<th className="py-1 text-left font-medium">{name}</th>
							{STARS.map((star) => {
								const count = stars.filter((one) => one === star).length
								return (
									<td key={star} className={cn("pr-2 text-right", !count && "text-muted-foreground")}>
										{count}
									</td>
								)
							})}
							<td className="pr-2 text-right text-muted-foreground">
								{stars.filter((star) => star == null).length}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</section>
	)
}

interface HeroPlayersProps {
	list: UsagePlayer[]
	/** Nicknames, by `UsagePlayer.p`. */
	names: string[]
	/** The content they brought the hero to. Without one, these are all who built the hero. */
	content?: UsageContent
	/** False when the game didn't keep Soul Weapons for these battles. */
	soul: boolean
}

/** Who has the hero, to look them up in the game. */
export default function HeroPlayers({ list, names, content, soul }: HeroPlayersProps) {
	if (!list.length) return null
	const scored = list.some(({ score }) => score !== undefined)
	const geared = list.some(({ uw, ut }) => uw !== undefined || ut)
	const table = (rows: UsagePlayer[]) => (
		<table className="w-full text-xs tabular-nums">
			<thead>
				<tr>
					<th className={HEAD}>Player</th>
					{scored && <th className={HEAD}>Score</th>}
					{geared && <th className={HEAD}>UW</th>}
					{geared && (
						<th className={HEAD} title="Stars of Unique Treasures 1 to 4">
							UT1–4
						</th>
					)}
					{geared && soul && (
						<th className={HEAD} title="Soul Weapon advancement and Ether level">
							SW
						</th>
					)}
				</tr>
			</thead>
			<tbody>
				{rows.map(({ p, score, uw, ut, sw, ether, used }) => (
					<tr key={p} className="border-t">
						<td className="py-1 pr-2 text-sm break-all select-text">
							{names[p]}
							{used && (
								<span className="text-muted-foreground" title="Used in recorded PvE content">
									{" "}
									✓
								</span>
							)}
						</td>
						{scored && (
							<td className="pr-2 whitespace-nowrap">
								{score !== undefined && content && formatScore(content.measure, score)}
							</td>
						)}
						{geared && <td className="pr-2 whitespace-nowrap">{uw === undefined ? "–" : `${uw}★`}</td>}
						{geared && (
							<td className="pr-2 whitespace-nowrap">
								{ut ? ut.map((star) => star ?? "–").join(" ") : "–"}
							</td>
						)}
						{geared && soul && (
							<td className="whitespace-nowrap">{sw === undefined ? "–" : `${sw} · E${ether ?? 0}`}</td>
						)}
					</tr>
				))}
			</tbody>
		</table>
	)
	return (
		<section className="space-y-1.5">
			<h4 className="text-sm font-medium">Players ({list.length})</h4>
			{!content && (
				<p className="text-xs text-muted-foreground">
					The most invested first. ✓ used them in recorded PvE content.
				</p>
			)}
			{table(list.slice(0, FIRST))}
			{list.length > FIRST && (
				<details>
					<summary className="cursor-pointer text-sm font-medium">{list.length - FIRST} more</summary>
					{table(list.slice(FIRST))}
				</details>
			)}
		</section>
	)
}
