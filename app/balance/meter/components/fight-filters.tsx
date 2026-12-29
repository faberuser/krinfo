"use client"

import { useRouter } from "next/navigation"
import { useOptimistic, useTransition } from "react"
import LiveSearch from "@/app/balance/components/live-search"
import { meterPath } from "@/app/balance/meter/components/meter-path"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
	METER_MODES,
	METER_RESULTS,
	METER_SORTS,
	NO_FILTERS,
	type MeterChoices,
	type MeterFilters,
} from "@/lib/balance/meter-filters"
import { cn } from "@/lib/utils"

interface Option {
	value: string
	label: string
}

const ANY = "any:"

const fromNames = (names: string[]): Option[] => names.map((name) => ({ value: name, label: name }))
const fromLabels = (labels: Record<string, string>): Option[] =>
	Object.entries(labels).map(([value, label]) => ({ value, label }))

/** Search, filters and sorting. They are all in the address, so a filtered list can be shared. */
export default function FightFilters({ filters, choices }: { filters: MeterFilters; choices: MeterChoices }) {
	const router = useRouter()
	const [pending, start] = useTransition()
	/** What was asked for last, so that a quick second change adds to the first. */
	const [wanted, setWanted] = useOptimistic(filters)

	function apply(change: Partial<MeterFilters>) {
		const next = { ...wanted, ...change }
		start(() => {
			setWanted(next)
			router.push(meterPath(next), { scroll: false })
		})
	}

	/** Called in the search box's own transition. */
	function search(query: string) {
		const next = { ...wanted, query }
		setWanted(next)
		router.replace(meterPath(next), { scroll: false })
	}

	function choice(label: string, name: "mode" | "boss" | "hero" | "result" | "uploader", options: Option[]) {
		const value = wanted[name]
		// From an old link: its last fight may be gone.
		const known = !value || options.some((option) => option.value === value)
		const listed = known
			? options
			: [{ value, label: name === "uploader" ? "Unknown uploader" : value }, ...options]
		return (
			<Select value={value ?? ANY} onValueChange={(next) => apply({ [name]: next === ANY ? null : next })}>
				<SelectTrigger size="sm" aria-label={label} className={cn("max-w-56", value && "border-primary")}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={ANY}>{label}</SelectItem>
					{listed.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		)
	}

	const active = meterPath({ ...wanted, sort: NO_FILTERS.sort }) !== meterPath(NO_FILTERS)
	return (
		<div className="space-y-2" aria-busy={pending}>
			<LiveSearch
				query={filters.query}
				onSearch={search}
				label="Search fights"
				placeholder="Search bosses, heroes, dates, uploaders"
			/>
			<div className={cn("flex flex-wrap items-center gap-2", pending && "opacity-70")}>
				{choice("Any mode", "mode", fromLabels(METER_MODES))}
				{choice("Any boss", "boss", fromNames(choices.bosses))}
				{choice("Any hero", "hero", fromNames(choices.heroes))}
				{choice("Any result", "result", fromLabels(METER_RESULTS))}
				{choice(
					"Any uploader",
					"uploader",
					choices.uploaders.map(({ id, name }) => ({ value: id, label: name })),
				)}
				{active && (
					<Button size="sm" variant="ghost" onClick={() => apply({ ...NO_FILTERS, sort: wanted.sort })}>
						Clear filters
					</Button>
				)}
				<Select value={wanted.sort} onValueChange={(sort) => apply({ sort: sort as MeterFilters["sort"] })}>
					<SelectTrigger size="sm" aria-label="Sort by" className="sm:ml-auto">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{fromLabels(METER_SORTS).map(({ value, label }) => (
							<SelectItem key={value} value={value}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
		</div>
	)
}
