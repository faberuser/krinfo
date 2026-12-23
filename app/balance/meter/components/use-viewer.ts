import { useEffect, useEffectEvent, useRef, useState } from "react"
import { flushSync } from "react-dom"

const READY_TIMEOUT_MS = 20_000

interface Fight {
	id: string
	name: string
	/** Who uploaded it. */
	by: string
	text: string
}

/**
 * Hands fights to the viewer in the iframe. The viewer says "krmeter-ready" once it can take one, and again
 * whenever it's pinged. Every fight waits for a new answer, so a viewer that is still loading, or was
 * reloaded, never misses it. `onShow` must bring the viewer into view: a fight is about to appear in it.
 */
export function useViewer(basePath: string, onShow: () => void) {
	const frame = useRef<HTMLIFrameElement>(null)
	const request = useRef<AbortController | null>(null)
	const [loading, setLoading] = useState<string | null>(null)
	/** Loaded, and waiting for the viewer. */
	const [held, setHeld] = useState<Fight | null>(null)
	const [error, setError] = useState<string>()

	const ping = () => frame.current?.contentWindow?.postMessage({ type: "krmeter-ping" }, "*")

	const show = useEffectEvent(onShow)

	useEffect(() => () => request.current?.abort(), [])

	useEffect(() => {
		if (!held) return
		function stop() {
			window.removeEventListener("message", receive)
			window.clearTimeout(timer)
		}
		function receive(event: MessageEvent) {
			const viewer = frame.current?.contentWindow
			// The viewer's origin is opaque, so its window is what tells it apart.
			if (!held || !viewer || event.source !== viewer || event.data?.type !== "krmeter-ready") return
			stop()
			// Shown first, so that it can be scrolled to.
			flushSync(show)
			viewer.postMessage({ type: "krmeter-log", name: held.name, by: held.by, text: held.text }, "*")
			frame.current?.scrollIntoView({ behavior: "smooth", block: "start" })
			setHeld(null)
		}
		const timer = window.setTimeout(() => {
			stop()
			setHeld(null)
			setError("The viewer didn't load. Reload the page and try again.")
		}, READY_TIMEOUT_MS)
		window.addEventListener("message", receive)
		ping()
		return stop
	}, [held])

	/**
	 * The viewer runs without this site's origin, so it can't fetch with the sign-in itself: the page
	 * fetches the fight and hands its text to the viewer. Opening another fight drops the one before it.
	 */
	async function open(id: string, name: string, by: string) {
		request.current?.abort()
		const current = new AbortController()
		request.current = current
		setError(undefined)
		setHeld(null)
		setLoading(id)
		try {
			const response = await fetch(`${basePath}/api/balance/meter/logs/${id}`, {
				cache: "no-store",
				signal: current.signal,
			})
			if (!response.ok)
				throw new Error(response.status === 404 ? "This fight was deleted." : "The fight couldn't be loaded.")
			const text = await new Response(response.body!.pipeThrough(new DecompressionStream("gzip"))).text()
			if (current.signal.aborted) return
			setHeld({ id, name: `${id.slice(0, 6)} ${name}`, by, text })
		} catch (failure) {
			if (current.signal.aborted) return
			setError(failure instanceof Error && failure.message ? failure.message : "The fight couldn't be loaded.")
		}
		setLoading(null)
	}

	return { frame, ping, open, opening: loading ?? held?.id ?? null, error }
}
