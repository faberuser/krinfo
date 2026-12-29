"use client"

import { useRouter } from "next/navigation"
import { boardPath } from "@/app/balance/components/board-path"
import LiveSearch from "@/app/balance/components/live-search"

interface BoardSearchProps {
	q: string
	/** The filters to search within. */
	show: string | null
	kind: string | null
}

/** Searches the board while typing. The words are in the address, so a search can be shared. */
export default function BoardSearch({ q, show, kind }: BoardSearchProps) {
	const router = useRouter()
	return (
		<LiveSearch
			query={q}
			onSearch={(text) => router.replace(boardPath(show, kind, text), { scroll: false })}
			label="Search the board"
			placeholder="Search heroes, bosses, artifacts or text"
		/>
	)
}
