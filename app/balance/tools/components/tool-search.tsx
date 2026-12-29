"use client"

import { useRouter } from "next/navigation"
import LiveSearch from "@/app/balance/components/live-search"

/** Searches the tools while typing. The words are in the address, so a search can be shared. */
export default function ToolSearch({ q }: { q: string }) {
	const router = useRouter()
	return (
		<LiveSearch
			query={q}
			onSearch={(text) =>
				router.replace(text ? `/balance/tools?${new URLSearchParams({ q: text })}` : "/balance/tools", {
					scroll: false,
				})
			}
			label="Search tools"
			placeholder="Search titles, descriptions and file names"
		/>
	)
}
