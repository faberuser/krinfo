"use client"

import { useState, useTransition } from "react"
import { Link2, Loader2, Trash2 } from "lucide-react"
import Link from "next/link"
import ActionForm from "@/app/balance/components/action-form"
import CopyButton from "@/app/balance/components/copy-button"
import Notice from "@/app/balance/components/notice"
import FightFilters from "@/app/balance/meter/components/fight-filters"
import { meterPath } from "@/app/balance/meter/components/meter-path"
import ShareLogs from "@/app/balance/meter/components/share-logs"
import StorageUse from "@/app/balance/meter/components/storage-use"
import { useViewer } from "@/app/balance/meter/components/use-viewer"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { deleteMeterLogsAction, meterConnectAction, revokeMeterKeyAction } from "@/lib/balance/actions"
import type { MeterKey, MeterLog } from "@/lib/balance/meter"
import {
	METER_MODES,
	METER_RESULTS,
	NO_FILTERS,
	meterMode,
	type MeterChoices,
	type MeterFilters,
} from "@/lib/balance/meter-filters"

interface MyMeter {
	keys: MeterKey[]
	usage: { bytes: number; count: number }
	storageLimit: number
}

interface Props {
	/** One page of the fights that match the search and filters. */
	logs: MeterLog[]
	/** How many match on all pages. */
	total: number
	page: number
	pages: number
	filters: MeterFilters
	/** What the filters can be set to. Empty when nobody has uploaded a fight yet. */
	choices: MeterChoices
	/** Null for viewers, who can't connect a meter. */
	meter: MyMeter | null
	userId: string
	userName: string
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
export default function MeterBoard({
	logs,
	total,
	page,
	pages,
	filters,
	choices,
	meter,
	userId,
	userName,
	isOwner,
	siteUrl,
	basePath,
	viewerSrc,
	now,
}: Props) {
	// An address that asks for certain fights, such as a shared search, opens on the list.
	const [tab, setTab] = useState(meterPath(filters, page) === meterPath(NO_FILTERS) ? "viewer" : "fights")
	const { frame, ping, open, opening, error } = useViewer(basePath, () => setTab("viewer"))
	const any = choices.uploaders.length > 0
	const filtered = meterPath({ ...filters, sort: NO_FILTERS.sort }) !== meterPath(NO_FILTERS)
	const count = `${total} ${total === 1 ? "fight" : "fights"}${filtered ? " found" : ""}`

	return (
		<Tabs value={tab} onValueChange={setTab} className="gap-4">
			<TabsList>
				<TabsTrigger value="viewer">Log viewer</TabsTrigger>
				<TabsTrigger value="fights">Uploaded fights</TabsTrigger>
			</TabsList>
			{/* Both stay on the page while hidden: the viewer keeps its fight, and a connect link isn't lost. */}
			<TabsContent value="fights" forceMount className="space-y-6 data-[state=inactive]:hidden">
				{meter && <Connect meter={meter} siteUrl={siteUrl} now={now} />}
				<Card className="gap-4">
					<CardHeader>
						<CardTitle>
							<h2>Uploaded fights</h2>
						</CardTitle>
						<CardDescription>
							{any
								? "Everyone's fights, for everyone on the team. Open one to see it in the viewer. Fights stay until someone deletes them."
								: `No fights yet.${meter ? " Connect your KR Meter above, then upload fights from its list." : ""}`}
						</CardDescription>
					</CardHeader>
					{any && (
						<CardContent className="space-y-3">
							<FightFilters filters={filters} choices={choices} />
							{error && <Notice kind="error">{error}</Notice>}
							<div
								// Start at the top of each page.
								key={meterPath(filters, page)}
								className="max-h-[420px] overflow-auto rounded-md border"
							>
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
										{logs.map((log) => (
											<tr key={log.id} className="hover:bg-muted/40 border-t">
												<td className="px-3 py-2 whitespace-nowrap tabular-nums">
													{log.summary.date}
												</td>
												<td className="px-3 py-2">
													<span className="font-medium">
														{log.summary.boss || "Unknown enemy"}
													</span>{" "}
													<span className="text-muted-foreground text-xs">
														{METER_MODES[meterMode(log.summary.chapter)]}{" "}
														{log.summary.chapter}-{log.summary.dungeon}
														{log.summary.result &&
															` · ${METER_RESULTS[log.summary.result]}`}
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
															onClick={() => open(log.id, log.name, log.uploaderName)}
															disabled={opening === log.id}
														>
															{opening === log.id && <Loader2 className="animate-spin" />}
															{opening === log.id ? "Opening" : "Open"}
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
										{!logs.length && (
											<tr>
												<td colSpan={6} className="text-muted-foreground px-3 py-6 text-center">
													No fights match.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>
							<nav
								aria-label="Pages"
								className="flex flex-wrap items-center justify-center gap-3 text-sm"
							>
								{page > 1 && (
									<Button asChild size="sm" variant="outline">
										<Link href={meterPath(filters, page - 1)} scroll={false}>
											Previous
										</Link>
									</Button>
								)}
								<span>
									Page {page} of {pages} <span className="text-muted-foreground">({count})</span>
								</span>
								{page < pages && (
									<Button asChild size="sm" variant="outline">
										<Link href={meterPath(filters, page + 1)} scroll={false}>
											Next
										</Link>
									</Button>
								)}
							</nav>
						</CardContent>
					)}
				</Card>
			</TabsContent>
			<TabsContent value="viewer" forceMount className="space-y-3 data-[state=inactive]:hidden">
				{meter && <ShareLogs frame={frame} basePath={basePath} userName={userName} />}
				<iframe
					ref={frame}
					onLoad={ping}
					src={viewerSrc}
					title="KR Meter log viewer"
					// No allow-same-origin: the viewer runs in its own origin, away from the balance board's session.
					sandbox="allow-scripts allow-modals"
					className="h-[calc(100svh-6rem)] min-h-[480px] w-full scroll-mt-4 rounded-lg border"
				/>
			</TabsContent>
		</Tabs>
	)
}

/** Make a connect link for the KR Meter app, and see or disconnect the meters already connected. */
function Connect({ meter, siteUrl, now }: { meter: MyMeter; siteUrl: string; now: number }) {
	const { keys, usage, storageLimit } = meter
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
					Connect the KR Meter app once, then pick fights in its list and press Upload to share them here.
					Nothing uploads by itself. The app gets a key that can only upload fights for you; disconnect it
					here at any time.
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
				<StorageUse {...usage} limit={storageLimit} />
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
