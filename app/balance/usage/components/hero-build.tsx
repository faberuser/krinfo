import Bar from "@/app/balance/usage/components/bar"
import type { UsageBuild, UsageInvestment, UsageShare } from "@/lib/balance/usage"

function Shares({ title, items, players }: { title: string; items: UsageShare[]; players: number }) {
	if (!items.length) return null
	return (
		<section className="space-y-1.5">
			<h4 className="text-sm font-medium">{title}</h4>
			<dl className="space-y-1">
				{items.map(({ name, count, share }) => (
					<div key={name} className="grid grid-cols-2 items-center gap-2 text-sm">
						<dt className="truncate text-muted-foreground" title={name}>
							{name}
						</dt>
						<dd>
							<Bar share={share} count={count} title={`${count} of ${players} players`} />
						</dd>
					</div>
				))}
			</dl>
		</section>
	)
}

function Investment({ investment }: { investment: UsageInvestment }) {
	const { players, t5, uw, uw5, ut, ut5, sw, sw1, sw2, swMax, ether } = investment
	const steps: [string, number | undefined][] = [
		["Transcended to T5", t5],
		["Unique Weapon", uw],
		["Unique Weapon 5★", uw5],
		["Unique Treasure", ut],
		["Unique Treasure 5★", ut5],
		["Soul Weapon (SW)", sw],
		["SW advancement 1", sw1],
		["SW advancement 2", sw2],
		["SW 2 and Ether 20", swMax],
	]
	const items = steps.flatMap(([name, count]) =>
		count === undefined ? [] : [{ name, count, share: (100 * count) / players }],
	)
	return (
		<div className="space-y-1.5">
			<Shares title="Investment" items={items} players={players} />
			<p className="text-xs text-muted-foreground">
				{sw === undefined
					? "These battles were saved without the Soul Weapon. New recordings include it."
					: ether != null && `Half of the Soul Weapons here are at Ether level ${ether} or higher.`}
			</p>
		</div>
	)
}

/** How players built a hero: what they invested first, then what they chose. */
export default function HeroBuild({ build }: { build: UsageBuild }) {
	const { players } = build
	return (
		<div className="space-y-5">
			<Investment investment={build.investment} />
			<Shares title="Gear sets" items={build.sets} players={players} />
			<Shares title="Gear options, on any piece" items={build.options} players={players} />
			<details className="group">
				<summary className="cursor-pointer text-sm font-medium">Gear options by piece</summary>
				<div className="mt-3 space-y-4 border-l pl-3">
					{build.optionsByPart.map(({ part, players: wearing, options }) => (
						<Shares key={part} title={part} items={options} players={wearing} />
					))}
				</div>
			</details>
			<Shares title="Unique Treasures worn" items={build.treasures} players={players} />
			<Shares title="Artifacts" items={build.artifacts} players={players} />
			<Shares title="Runes" items={build.runes} players={players} />
		</div>
	)
}
