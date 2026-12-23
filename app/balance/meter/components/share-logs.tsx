"use client"

import { Check, Loader2, Users } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react"
import Notice from "@/app/balance/components/notice"

/** The session ended, no right to upload, or no space left: the other files would get the same answer. */
const STOP = [401, 403, 507]

interface OpenedLog {
	name: string
	file: File
}

const isLog = (value: unknown): value is OpenedLog => {
	const log = value as Partial<OpenedLog> | null
	return typeof log?.name === "string" && log.file instanceof File
}

/** The file as uploads are kept: packed. A .gz already is. */
async function pack(file: File): Promise<Blob> {
	const start = new Uint8Array(await file.slice(0, 2).arrayBuffer())
	if (start[0] === 0x1f && start[1] === 0x8b) return file
	return new Response(file.stream().pipeThrough(new CompressionStream("gzip"))).blob()
}

interface ShareLogsProps {
	frame: RefObject<HTMLIFrameElement | null>
	basePath: string
	/** The viewer shows this name on what gets uploaded. */
	userName: string
}

/** Uploads every log opened in the viewer, for the whole team, and says so. */
export default function ShareLogs({ frame, basePath, userName }: ShareLogsProps) {
	const router = useRouter()
	/** Waiting or being uploaded, the first one now. */
	const queue = useRef<OpenedLog[]>([])
	const [left, setLeft] = useState(0)
	const [done, setDone] = useState(0)
	const [errors, setErrors] = useState<string[]>([])

	async function send({ name, file }: OpenedLog): Promise<{ error?: string; stop?: boolean }> {
		try {
			const query = new URLSearchParams({ name: name.toWellFormed() })
			const response = await fetch(`${basePath}/api/balance/meter/upload?${query}`, {
				method: "POST",
				headers: { "Content-Type": "application/gzip" },
				body: await pack(file),
			})
			if (response.ok) return {}
			// A server in front of this one may answer with something else than JSON.
			const answer = (await response.json().catch(() => null)) as { error?: string } | null
			return { error: answer?.error ?? "It couldn't be uploaded.", stop: STOP.includes(response.status) }
		} catch {
			return { error: "It couldn't be read, or the site couldn't be reached." }
		}
	}

	const upload = useEffectEvent(async (opened: OpenedLog[]) => {
		const waiting = queue.current
		const busy = waiting.length > 0
		waiting.push(...opened)
		setLeft(waiting.length)
		if (busy) return
		setDone(0)
		setErrors([])
		while (waiting.length) {
			const log = waiting[0]
			const { error, stop } = await send(log)
			waiting.shift()
			if (error) {
				const skipped = stop ? waiting.splice(0).length : 0
				setErrors((all) => [
					...all,
					`${log.name}: ${error}`,
					...(skipped ? [`${skipped} more not uploaded.`] : []),
				])
			} else {
				frame.current?.contentWindow?.postMessage(
					{ type: "krmeter-uploaded", name: log.name, by: userName },
					"*",
				)
				setDone((count) => count + 1)
			}
			setLeft(waiting.length)
		}
		router.refresh()
	})

	useEffect(() => {
		const offer = () => frame.current?.contentWindow?.postMessage({ type: "krmeter-host", upload: true }, "*")
		function receive(event: MessageEvent) {
			const viewer = frame.current?.contentWindow
			// The viewer's origin is opaque, so its window is what tells it apart.
			if (!viewer || event.source !== viewer) return
			if (event.data?.type === "krmeter-ready") offer()
			if (event.data?.type !== "krmeter-opened" || !Array.isArray(event.data.files)) return
			const opened: OpenedLog[] = event.data.files.filter(isLog)
			if (opened.length) void upload(opened)
		}
		window.addEventListener("message", receive)
		// The viewer may have been ready before this page was.
		offer()
		return () => window.removeEventListener("message", receive)
	}, [frame])

	const fights = (count: number) => `${count} ${count === 1 ? "fight" : "fights"}`
	const Icon = left ? Loader2 : done ? Check : Users
	return (
		<div className="space-y-2">
			<p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
				<Icon aria-hidden="true" className={left ? "size-4 shrink-0 animate-spin" : "size-4 shrink-0"} />
				{left
					? `Uploading, ${fights(left)} left`
					: done
						? `${fights(done)} shared with the team, with your name as the uploader. You can delete them under Uploaded fights.`
						: "Logs you open here are uploaded with your name, and everyone on the team can see them."}
			</p>
			{errors.length > 0 && (
				<Notice kind="error" title="Not uploaded, only you can see these">
					<ul className="max-h-40 overflow-auto break-all">
						{errors.map((error, i) => (
							<li key={i}>{error}</li>
						))}
					</ul>
				</Notice>
			)}
		</div>
	)
}
