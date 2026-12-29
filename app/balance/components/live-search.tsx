"use client"

import { useEffect, useEffectEvent, useState, useTransition } from "react"
import { SEARCH_CHARS, cleanSearch } from "@/app/balance/meter/components/meter-path"
import { ListPageSearch } from "@/components/list-page-header"

const TYPING_MS = 300

interface LiveSearchProps {
	/** The search now shown. */
	query: string
	/** Goes to the results that match. */
	onSearch: (query: string) => void
	label: string
	placeholder: string
}

/** The search box of the hero and boss lists, but searching on the server, shortly after the typing stops. */
export default function LiveSearch({ query, onSearch, label, placeholder }: LiveSearchProps) {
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
		<ListPageSearch
			value={text}
			onValueChange={setText}
			maxLength={SEARCH_CHARS}
			placeholder={placeholder}
			aria-label={label}
			busy={searching}
		/>
	)
}
