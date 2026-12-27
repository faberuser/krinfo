"use client"

import { ArrowDownUp, ArrowDownWideNarrow, ArrowUpNarrowWide, Swords, UsersRound } from "lucide-react"
import { useRouter } from "next/navigation"
import { useOptimistic, useTransition } from "react"
import FightSearch from "@/app/balance/meter/components/fight-search"
import { SearchableFilter } from "@/components/searchable-filter"
import { Button } from "@/components/ui/button"
import { ALL_HEROES, HERO_CLASSES, usagePath, type UsageView } from "@/lib/balance/usage-view"
import { cn } from "@/lib/utils"

const ANY = "any"

interface UsageFiltersProps {
	view: UsageView
	/** Every content there is, with how many players it has. */
	contents: { value: string; label: string; group: string; detail: string }[]
	sorts: { value: string; label: string }[]
	/** How many of the heroes match. */
	shown: number
	total: number
}

/** Content, search, class and sorting. They are all in the address, so a filtered list can be shared. */
export default function UsageFilters({ view, contents, sorts, shown, total }: UsageFiltersProps) {
	const router = useRouter()
	const [pending, start] = useTransition()
	/** What was asked for last, so that a quick second change adds to the first. */
	const [wanted, setWanted] = useOptimistic(view)

	function apply(change: Partial<UsageView>) {
		const next = { ...wanted, ...change }
		start(() => {
			setWanted(next)
			router.push(usagePath(next), { scroll: false })
		})
	}

	/** Called in the search box's own transition. */
	function search(q: string) {
		const next = { ...wanted, q }
		setWanted(next)
		router.replace(usagePath(next), { scroll: false })
	}

	const direction = wanted.reverse ? "Reversed order" : "Normal order"
	return (
		<div className="space-y-2" aria-busy={pending}>
			<div className={cn("flex flex-wrap items-center gap-2", pending && "opacity-70")}>
				<SearchableFilter
					label="Content"
					icon={<Swords className="size-4" aria-hidden="true" />}
					searchPlaceholder="Search content..."
					exact
					className="sm:w-96"
					value={wanted.content}
					// Each content has its own sorting.
					onValueChange={(content) => apply({ content, sort: null, reverse: false })}
					options={[{ value: ALL_HEROES, label: "Builds and investment" }, ...contents]}
				/>
				<SearchableFilter
					label="Filter by class"
					icon={<UsersRound className="size-4" aria-hidden="true" />}
					searchPlaceholder="Search classes..."
					className="sm:w-44"
					value={wanted.type ?? ANY}
					onValueChange={(type) => apply({ type: type === ANY ? null : type })}
					options={[
						{ value: ANY, label: "All classes" },
						...HERO_CLASSES.map((name) => ({
							value: name,
							label: name,
							icon: `/kingsraid-data/assets/classes/${name.toLowerCase()}.png`,
						})),
					]}
				/>
				<div className="flex w-full gap-1 sm:w-auto">
					<SearchableFilter
						label="Sort by"
						icon={<ArrowDownUp className="size-4" aria-hidden="true" />}
						searchPlaceholder="Search sorting..."
						className="flex-1 sm:w-64"
						value={wanted.sort ?? sorts[0].value}
						onValueChange={(sort) => apply({ sort: sort === sorts[0].value ? null : sort, reverse: false })}
						options={sorts}
					/>
					<Button
						variant="outline"
						size="icon"
						aria-label="Reverse the order"
						aria-pressed={wanted.reverse}
						title={direction}
						onClick={() => apply({ reverse: !wanted.reverse })}
					>
						{wanted.reverse ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
					</Button>
				</div>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<div className="w-full sm:w-96">
					<FightSearch query={view.q} onSearch={search} label="Search heroes" placeholder="Search heroes" />
				</div>
				<span className="text-sm text-muted-foreground tabular-nums" role="status">
					{shown === total ? `${total} heroes` : `${shown} of ${total} heroes`}
				</span>
				{(wanted.q || wanted.type) && (
					<Button size="sm" variant="ghost" onClick={() => apply({ q: "", type: null })}>
						Clear filters
					</Button>
				)}
			</div>
		</div>
	)
}
