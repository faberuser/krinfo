"use client"

import { Loader2, Search } from "lucide-react"
import { useEffect, useEffectEvent, useState, useTransition } from "react"
import { SEARCH_CHARS, cleanSearch } from "@/app/balance/meter/components/meter-path"
import { Input } from "@/components/ui/input"

const TYPING_MS = 300

interface FightSearchProps {
	/** The search now shown. */
	query: string
	/** Goes to the fights that match. */
	onSearch: (query: string) => void
	label?: string
	placeholder?: string
}

/** Searches on the server, shortly after the typing stops. */
export default function FightSearch({
	query,
	onSearch,
	label = "Search fights",
	placeholder = "Search bosses, heroes, dates, uploaders",
}: FightSearchProps) {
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

	const search = useEffectEvent(onSearch)

	useEffect(() => {
		const next = cleanSearch(text)
		if (next === asked) return
		const timer = window.setTimeout(() => {
			setAsked(next)
			startSearch(() => search(next))
		}, TYPING_MS)
		return () => window.clearTimeout(timer)
	}, [text, asked])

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
				placeholder={placeholder}
				aria-label={label}
				className="border-0 shadow-none focus-visible:ring-0"
			/>
		</label>
	)
}
