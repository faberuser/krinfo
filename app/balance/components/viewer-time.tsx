"use client"

import { useTimeZone } from "@/app/balance/components/use-time-zone"
import { dayIn, exactTime } from "@/lib/balance/time"

interface ViewerTimeProps {
	at: number
	/** When the page was made, so that the server and the browser agree on how long ago it was. */
	now: number
}

/** How long ago, with the exact time on hover, in the viewer's time zone. */
export default function ViewerTime({ at, now }: ViewerTimeProps) {
	const timeZone = useTimeZone()
	const minutes = Math.floor((now - at) / 60_000)
	const hours = Math.floor(minutes / 60)
	const days = Math.floor(hours / 24)
	const unit = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"} ago`
	const text =
		minutes < 1
			? "just now"
			: hours < 1
				? unit(minutes, "minute")
				: days < 1
					? unit(hours, "hour")
					: days < 14
						? unit(days, "day")
						: dayIn(at, timeZone)
	return (
		<time dateTime={new Date(at).toISOString()} title={exactTime(at, timeZone)}>
			{text}
		</time>
	)
}
