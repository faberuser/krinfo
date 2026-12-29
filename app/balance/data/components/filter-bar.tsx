"use client"

import { LayoutGrid, List } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useOptimistic, useTransition } from "react"
import LiveSearch from "@/app/balance/components/live-search"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SORTS, dataPath, type DataFilters } from "@/lib/balance/data"
import { cn } from "@/lib/utils"

export interface FilterOption {
	value: string
	label: string
}

interface FilterBarProps {
	filters: DataFilters
	tags: FilterOption[]
	subjects: FilterOption[]
	authors: FilterOption[]
}

const ANY = "any:"

/** Search, filters and sorting. They are all in the address, so a filtered view can be shared. */
export default function FilterBar({ filters, tags, subjects, authors }: FilterBarProps) {
	const router = useRouter()
	const [pending, startTransition] = useTransition()
	/** What was asked for last, so that a quick second change adds to the first. */
	const [wanted, setWanted] = useOptimistic(filters)

	function apply(change: Partial<DataFilters>) {
		startTransition(() => {
			setWanted({ ...wanted, ...change })
			router.push(dataPath(wanted, change), { scroll: false })
		})
	}

	/** Called in the search box's own transition. */
	function search(q: string) {
		setWanted({ ...wanted, q })
		router.replace(dataPath(wanted, { q }), { scroll: false })
	}

	const choice = (label: string, value: string | null, options: FilterOption[], name: keyof DataFilters) =>
		(options.length > 0 || value) && (
			<Select value={value ?? ANY} onValueChange={(next) => apply({ [name]: next === ANY ? null : next })}>
				<SelectTrigger size="sm" aria-label={label} className={cn("max-w-56", value && "border-primary")}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={ANY}>{label}</SelectItem>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		)

	const active = filters.q || filters.tag || filters.subject || filters.author || filters.images
	return (
		<div className={cn("space-y-2", pending && "opacity-70")} aria-busy={pending}>
			<LiveSearch
				query={filters.q}
				onSearch={search}
				label="Search entries"
				placeholder="Search titles, text, tags and names"
			/>
			<div className="flex flex-wrap items-center gap-2">
				{choice("About anything", wanted.subject, subjects, "subject")}
				{choice("Any tag", wanted.tag, tags, "tag")}
				{choice("Any author", wanted.author, authors, "author")}
				{choice(
					"With or without images",
					wanted.images,
					[
						{ value: "yes", label: "With images" },
						{ value: "no", label: "Without images" },
					],
					"images",
				)}
				{active && (
					<Button asChild size="sm" variant="ghost">
						<Link href={dataPath({ folder: filters.folder, sort: filters.sort, view: filters.view })}>
							Clear filters
						</Link>
					</Button>
				)}
				<div className="flex items-center gap-1 sm:ml-auto">
					<Select value={wanted.sort} onValueChange={(sort) => apply({ sort: sort as DataFilters["sort"] })}>
						<SelectTrigger size="sm" aria-label="Sort by">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{Object.entries(SORTS).map(([value, label]) => (
								<SelectItem key={value} value={value}>
									{label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					{(["grid", "list"] as const).map((view) => (
						<Button
							key={view}
							asChild
							size="icon"
							variant={filters.view === view ? "secondary" : "ghost"}
							className="size-8"
						>
							<Link
								href={dataPath(filters, { view, page: filters.page })}
								scroll={false}
								aria-label={view === "grid" ? "Show as a grid" : "Show as a list"}
								aria-current={filters.view === view ? "true" : undefined}
							>
								{view === "grid" ? <LayoutGrid /> : <List />}
							</Link>
						</Button>
					))}
				</div>
			</div>
		</div>
	)
}
