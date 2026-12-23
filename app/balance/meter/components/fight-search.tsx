"use client"

import { Loader2, Search } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { SEARCH_CHARS, cleanSearch, meterPath } from "@/app/balance/meter/components/meter-path"
import { Input } from "@/components/ui/input"

const TYPING_MS = 300

/** Searches all fights on the server, shortly after the typing stops. `query` is the search now shown. */
export default function FightSearch({ query }: { query: string }) {
	const router = useRouter()
	const [searching, startSearch] = useTransition()
	const [text, setText] = useState(query)
	/** The search last asked for. */
	const [asked, setAsked] = useState(query)
	const [shown, setShown] = useState(query)

	// The address changed some other way, such as the Back button. Answers to what was typed here are
	// left alone, so they never overwrite newer typing.
	if (query !== shown) {
		setShown(query)
		if (!searching && query !== asked) {
			setText(query)
			setAsked(query)
		}
	}

	useEffect(() => {
		const next = cleanSearch(text)
		if (next === asked) return
		const timer = window.setTimeout(() => {
			setAsked(next)
			startSearch(() => router.replace(meterPath(next), { scroll: false }))
		}, TYPING_MS)
		return () => window.clearTimeout(timer)
	}, [text, asked, router])

	return (
		<label className="flex max-w-sm items-center gap-2 rounded-md border px-2" aria-busy={searching}>
			{searching ? (
				<Loader2 className="text-muted-foreground size-4 animate-spin" />
			) : (
				<Search className="text-muted-foreground size-4" />
			)}
			<Input
				value={text}
				onChange={(event) => setText(event.target.value)}
				maxLength={SEARCH_CHARS}
				placeholder="Search bosses, heroes, dates, uploaders"
				aria-label="Search fights"
				className="border-0 shadow-none focus-visible:ring-0"
			/>
		</label>
	)
}
