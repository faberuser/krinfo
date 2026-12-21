"use client"

import { useMemo, useRef, useState, useTransition } from "react"
import { Link2, Loader2, Search, Trash2 } from "lucide-react"
import ActionForm from "@/app/balance/components/action-form"
import CopyButton from "@/app/balance/components/copy-button"
import Notice from "@/app/balance/components/notice"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { deleteMeterLogsAction, meterConnectAction, revokeMeterKeyAction } from "@/lib/balance/actions"
import type { MeterKey, MeterLog } from "@/lib/balance/meter"

interface Props {
	logs: MeterLog[]
	/** Null for viewers, who can't connect a meter. */
	keys: MeterKey[] | null
	userId: string
	isOwner: boolean
	siteUrl: string
	basePath: string
	viewerSrc: string
	/** When the page was made, for "5 minutes ago". */
	now: number
}

/** Like the board's Time, which can't be used here: its module reads files on the server. */
function Time({ at, now }: { at: number; now: number }) {
	const iso = new Date(at).toISOString()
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
					: unit(days, "day")
	return (
		<time dateTime={iso} title={`${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`} suppressHydrationWarning>
			{text}
		</time>
	)
}

const duration = (ms: number) => {
	const s = Math.max(0, Math.round(ms / 1000))
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/** Shared fights, connecting a meter, and the viewer they open in. */
export default function MeterBoard({ logs, keys, userId, isOwner, siteUrl, basePath, viewerSrc, now }: Props) {
	const frame = useRef<HTMLIFrameElement>(null)
	const [query, setQuery] = useState("")
	const [opening, setOpening] = useState<string | null>(null)
	const [error, setError] = useState<string>()
	const found = useMemo(() => {
		const words = query.toLowerCase().split(/\s+/).filter(Boolean)
		if (!words.length) return logs
		return logs.filter((log) => {
			const s = log.summary
			const hay = [s.boss, s.date, log.uploaderName, ...s.heroes, `${s.chapter}-${s.dungeon}`]
				.join(" ")
				.toLowerCase()
			return words.every((word) => hay.includes(word))
		})
	}, [logs, query])

	/**
	 * The viewer runs without this site's origin, so it can't fetch with the sign-in itself: the page
	 * fetches the fight and hands its text to the viewer.
	 */
	async function open(log: MeterLog) {
		setError(undefined)
		setOpening(log.id)
		try {
			const response = await fetch(`${basePath}/api/balance/meter/logs/${log.id}`, { cache: "no-store" })
			if (!response.ok)
				throw new Error(response.status === 404 ? "This fight was deleted." : "The fight couldn't be loaded.")
			const text = await new Response(response.body!.pipeThrough(new DecompressionStream("gzip"))).text()
			frame.current?.contentWindow?.postMessage(
				{ type: "krmeter-log", name: `${log.id.slice(0, 6)} ${log.name}`, text },
				"*",
			)
			frame.current?.scrollIntoView({ behavior: "smooth", block: "start" })
		} catch (failure) {
			setError(failure instanceof Error && failure.message ? failure.message : "The fight couldn't be loaded.")
		} finally {
			setOpening(null)
		}
	}

	return (
		<div className="space-y-6">
			{keys && <Connect keys={keys} siteUrl={siteUrl} now={now} />}
			<Card className="gap-4">
				<CardHeader>
					<CardTitle>
						<h2>Uploaded fights</h2>
					</CardTitle>
					<CardDescription>
						{logs.length
							? `Everyone's fights, newest first${logs.length >= 500 ? " (the last 500)" : ""}. Open one to see it below.`
							: "No fights yet. Connect your KR Meter above and they show up here after each battle."}
					</CardDescription>
				</CardHeader>
				{logs.length > 0 && (
					<CardContent className="space-y-3">
						<label className="flex max-w-sm items-center gap-2 rounded-md border px-2">
							<Search className="text-muted-foreground size-4" />
							<Input
								value={query}
								onChange={(event) => setQuery(event.target.value)}
								placeholder="Search bosses, heroes, dates, uploaders"
								className="border-0 shadow-none focus-visible:ring-0"
							/>
						</label>
						{error && <Notice kind="error">{error}</Notice>}
						<div className="max-h-[420px] overflow-auto rounded-md border">
							<table className="w-full text-sm">
								<thead className="bg-muted/50 sticky top-0 text-left">
									<tr>
										<th className="px-3 py-2 font-medium">Played</th>
										<th className="px-3 py-2 font-medium">Encounter</th>
										<th className="px-3 py-2 font-medium">Team</th>
										<th className="px-3 py-2 text-right font-medium">Time</th>
										<th className="px-3 py-2 font-medium">Uploaded by</th>
										<th className="px-3 py-2" />
									</tr>
								</thead>
								<tbody>
									{found.map((log) => (
										<tr key={log.id} className="hover:bg-muted/40 border-t">
											<td className="px-3 py-2 whitespace-nowrap tabular-nums">
												{log.summary.date}
											</td>
											<td className="px-3 py-2">
												<span className="font-medium">
													{log.summary.boss || "Unknown enemy"}
												</span>{" "}
												<span className="text-muted-foreground text-xs">
													{log.summary.chapter}-{log.summary.dungeon}
													{log.summary.end &&
													log.summary.end !== "win" &&
													log.summary.end !== "clear"
														? ` · ${log.summary.end}`
														: ""}
												</span>
											</td>
											<td className="text-muted-foreground px-3 py-2">
												{log.summary.heroes.join(", ")}
											</td>
											<td className="px-3 py-2 text-right tabular-nums">
												{duration(log.summary.durationMs)}
											</td>
											<td className="px-3 py-2 whitespace-nowrap">
												{log.uploaderName}{" "}
												<span className="text-muted-foreground text-xs">
													<Time at={log.uploadedAt} now={now} />
												</span>
											</td>
											<td className="px-3 py-2">
												<div className="flex justify-end gap-1">
													<Button
														size="sm"
														variant="outline"
														onClick={() => open(log)}
														disabled={opening !== null}
													>
														{opening === log.id && <Loader2 className="animate-spin" />}
														Open
													</Button>
													{(log.uploaderId === userId || isOwner) && (
														<ActionForm
															action={deleteMeterLogsAction}
															fields={{ ids: log.id }}
															ask={{
																title: "Delete this fight?",
																description: `${log.summary.boss || "This fight"}, played ${log.summary.date}, uploaded by ${log.uploaderName}. It's deleted for good for everyone.`,
																confirm: "Delete for good",
															}}
														>
															<Button
																size="sm"
																variant="ghost"
																aria-label="Delete this fight"
															>
																<Trash2 />
															</Button>
														</ActionForm>
													)}
												</div>
											</td>
										</tr>
									))}
									{!found.length && (
										<tr>
											<td colSpan={6} className="text-muted-foreground px-3 py-6 text-center">
												No fights match.
											</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
					</CardContent>
				)}
			</Card>
			<iframe
				ref={frame}
				src={viewerSrc}
				title="KR Meter log viewer"
				// No allow-same-origin: the viewer runs in its own origin, away from the balance board's session.
				sandbox="allow-scripts allow-modals"
				className="h-[calc(100svh-6rem)] min-h-[480px] w-full scroll-mt-4 rounded-lg border"
			/>
		</div>
	)
}

/** Make a connect link for the KR Meter app, and see or disconnect the meters already connected. */
function Connect({ keys, siteUrl, now }: { keys: MeterKey[]; siteUrl: string; now: number }) {
	const [link, setLink] = useState<string>()
	const [error, setError] = useState<string>()
	const [pending, start] = useTransition()
	function make() {
		setError(undefined)
		start(async () => {
			try {
				const result = await meterConnectAction()
				if (result.error || !result.code) setError(result.error ?? "Something went wrong.")
				else setLink(`${siteUrl}/balance/meter?connect=${result.code}`)
			} catch {
				setError("The site couldn't be reached. Reload the page and try again.")
			}
		})
	}
	return (
		<Card className="gap-4">
			<CardHeader>
				<CardTitle>
					<h2>Your KR Meter</h2>
				</CardTitle>
				<CardDescription>
					Connect the KR Meter app once and it uploads each fight here when the battle ends. The app gets a
					key that can only upload fights for you; disconnect it here at any time.
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3">
				{link ? (
					<div className="space-y-2">
						<p className="text-sm">
							In KR Meter, open <b>Setup</b>, paste this link under <b>Upload to krinfo</b> and press{" "}
							<b>Connect</b>. It works once, for 10 minutes.
						</p>
						<div className="flex flex-wrap items-center gap-2">
							<Input
								readOnly
								value={link}
								className="max-w-xl font-mono text-xs"
								onFocus={(e) => e.target.select()}
							/>
							<CopyButton text={link}>Copy link</CopyButton>
						</div>
					</div>
				) : (
					<Button onClick={make} disabled={pending}>
						{pending ? <Loader2 className="animate-spin" /> : <Link2 />}
						Connect KR Meter
					</Button>
				)}
				{error && <Notice kind="error">{error}</Notice>}
				{keys.length > 0 && (
					<ul className="divide-y rounded-md border text-sm">
						{keys.map((key) => (
							<li key={key.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
								<span>
									Meter connected <Time at={key.createdAt} now={now} />
								</span>
								<span className="text-muted-foreground">
									{key.lastUsedAt ? (
										<>
											· last upload <Time at={key.lastUsedAt} now={now} />
										</>
									) : (
										"· nothing uploaded yet"
									)}
								</span>
								<ActionForm
									action={revokeMeterKeyAction}
									fields={{ id: String(key.id) }}
									className="ml-auto"
									ask={{
										title: "Disconnect this meter?",
										description: "Its key stops working at once. Fights it already uploaded stay.",
										confirm: "Disconnect",
									}}
								>
									<Button size="sm" variant="outline">
										Disconnect
									</Button>
								</ActionForm>
							</li>
						))}
					</ul>
				)}
			</CardContent>
		</Card>
	)
}
