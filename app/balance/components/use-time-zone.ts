import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

/** The viewer's time zone. The server doesn't know it, so the page starts out in UTC. */
export const useTimeZone = () =>
	useSyncExternalStore(
		subscribe,
		() => Intl.DateTimeFormat().resolvedOptions().timeZone,
		() => "UTC",
	)
