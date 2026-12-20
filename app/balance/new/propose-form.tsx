"use client"

import { CircleCheck, Pencil, Trash2, TriangleAlert } from "lucide-react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"
import ChangeText from "@/app/balance/components/change-text"
import LetterIcon from "@/app/balance/components/letter-icon"
import Notice from "@/app/balance/components/notice"
import NamePicker from "@/app/balance/new/name-picker"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { proposeAction } from "@/lib/balance/actions"
import {
	LIMITS,
	TARGET_KINDS,
	canonicalName,
	isListed,
	parseProposals,
	portraitFile,
	targetKey,
	type KnownNames,
	type ProposalEntry,
	type TargetKind,
} from "@/lib/balance/parse"
import { KIND_SUFFIX } from "@/lib/balance/status"
import { STAGE_LABELS, type Stage } from "@/lib/balance/types"
import { cn } from "@/lib/utils"

type Existing = Record<string, { number: number; stage: Stage; authorName: string }>
type Draft = ProposalEntry & { id: number; editing: boolean }

const EXAMPLE = "Theo\n```\nS2: 'For Jane' activation 40% -> 30%\nS4: 171.6% M.ATK -> 132% M.ATK\n```"

/** What submitting this entry will do, so nobody replaces someone's pending work unseen. */
function notice(entry: Draft, existing: Existing, known: KnownNames): { text: string; warn: boolean } {
	const name = canonicalName(entry.kind, entry.name, known)
	if (!name) return { text: "Enter a name.", warn: true }
	if (!entry.body.trim()) return { text: "Write what changes.", warn: true }
	const current = existing[targetKey(entry.kind, name)]
	if (current) {
		const stage = STAGE_LABELS[current.stage].toLowerCase()
		if (current.stage === "review" || current.stage === "approved")
			return {
				text: `Replaces r${current.number} by ${current.authorName} (${stage}), which isn't on a server yet. Include anything you still want from it.`,
				warn: true,
			}
		return { text: `Becomes r${current.number + 1}. r${current.number} is ${stage}.`, warn: false }
	}
	if (entry.kind === "other")
		return { text: "Not a known hero, boss or artifact. Check the spelling, or keep it as Other.", warn: true }
	if (isListed(entry.kind) && !known[entry.kind].includes(name))
		return { text: `No ${entry.kind} has this name in the game data. Check the spelling.`, warn: true }
	return { text: "New proposal, starting at r1.", warn: false }
}

function Step({
	number,
	title,
	hint,
	children,
}: {
	number: number
	title: string
	hint: string
	children: React.ReactNode
}) {
	return (
		<Card className="gap-4">
			<CardHeader>
				<CardTitle>
					<h2>
						{number}. {title}
					</h2>
				</CardTitle>
				<CardDescription>{hint}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3">{children}</CardContent>
		</Card>
	)
}

interface ProposeFormProps {
	known: KnownNames
	existing: Existing
	required: number
}

export default function ProposeForm({ known, existing, required }: ProposeFormProps) {
	const router = useRouter()
	const [post, setPost] = useState("")
	const [drafts, setDrafts] = useState<Draft[]>([])
	const [ignored, setIgnored] = useState<string[]>([])
	const [message, setMessage] = useState<string>()
	const [pending, startTransition] = useTransition()
	const nextId = useRef(1)

	const withId = (entry: ProposalEntry, editing: boolean): Draft => ({ ...entry, id: nextId.current++, editing })

	function readPost() {
		const result = parseProposals(post, known)
		if (!result.entries.length) {
			setMessage("No names found. Put each name on its own line, followed by its changes.")
			return
		}
		setDrafts([...drafts, ...result.entries.map((entry) => withId(entry, false))])
		setIgnored(result.ignored)
		setPost("")
		setMessage(undefined)
	}

	function update(id: number, change: Partial<Draft>) {
		setDrafts(drafts.map((draft) => (draft.id === id ? { ...draft, ...change } : draft)))
	}

	/** A hero's name isn't kept for a boss or artifact, unless both exist. */
	function changeKind(draft: Draft, kind: TargetKind) {
		const name = canonicalName(draft.kind, draft.name, known)
		const listed = isListed(draft.kind) && known[draft.kind].includes(name)
		const fits = !isListed(kind) || !listed || known[kind].includes(name)
		update(draft.id, { kind, name: fits ? draft.name : "" })
	}

	function save() {
		const entries = drafts.map(({ kind, name, note, body }) => {
			const canonical = canonicalName(kind, name, known)
			const expected = existing[targetKey(kind, canonical)]?.number ?? 0
			return { kind, name: canonical, note, body, expected }
		})
		startTransition(async () => {
			try {
				const result = await proposeAction(entries)
				if (result.error) setMessage(result.error)
				else if (entries.length > 1) router.push("/balance")
				else {
					const [{ kind, name }] = entries
					router.push(`/balance/p/${encodeURIComponent(targetKey(kind, name))}`)
				}
			} catch {
				setMessage("The site couldn't be reached. Your text is still here, so try again.")
			}
		})
	}

	const checked = drafts.map((draft) => ({ draft, info: notice(draft, existing, known) }))
	const warnings = checked.filter(({ info }) => info.warn).length
	const incomplete = drafts.some((draft) => !draft.name.trim() || !draft.body.trim())
	const error = message && <Notice kind="error">{message}</Notice>

	return (
		<div className="space-y-4">
			<Step
				number={1}
				title="Paste the Discord post"
				hint="Use the same format as now: a name, then its changes in a code block. It gets split into one entry per hero, boss or artifact. Start a name with Bugfix: for a bugfix."
			>
				<Textarea
					value={post}
					onChange={(event) => setPost(event.target.value)}
					rows={drafts.length ? 3 : 10}
					placeholder={EXAMPLE}
					aria-label="Discord post"
					className="font-mono"
				/>
				<div className="flex flex-wrap gap-2">
					<Button type="button" onClick={readPost} disabled={!post.trim()}>
						Split into entries
					</Button>
					<Button
						type="button"
						variant="outline"
						onClick={() =>
							setDrafts([...drafts, withId({ kind: "hero", name: "", note: "", body: "" }, true)])
						}
					>
						Write one by hand
					</Button>
				</div>
				{!drafts.length && error}
				{ignored.length > 0 && (
					<Notice kind="warning" title="This text wasn't under a name, so it's left out:">
						<p className="whitespace-pre-wrap">{ignored.join("\n")}</p>
					</Notice>
				)}
			</Step>

			{drafts.length > 0 && (
				<Step
					number={2}
					title={`Check the ${drafts.length === 1 ? "entry" : `${drafts.length} entries`}`}
					hint="Make sure each one is under the right name. You can edit or remove them before submitting."
				>
					<ul className="space-y-3">
						{checked.map(({ draft, info }) => {
							const name = canonicalName(draft.kind, draft.name, known)
							const src =
								isListed(draft.kind) && known[draft.kind].includes(name)
									? `/kingsraid-data/assets/${portraitFile(draft.kind, name)}`
									: null
							return (
								<li key={draft.id}>
									<Card className={cn("gap-0 py-0 shadow-none", info.warn && "border-amber-500/60")}>
										<div className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
											{src ? (
												<Image
													src={src}
													alt=""
													width={36}
													height={36}
													className="size-9 rounded-md object-cover"
												/>
											) : (
												<LetterIcon name={name} size={36} />
											)}
											<div className="min-w-0 flex-1">
												<h3 className="font-medium">
													{name || "New entry"}
													{KIND_SUFFIX[draft.kind]}
													{draft.note && (
														<span className="ml-2 text-sm font-normal text-muted-foreground">
															{draft.note}
														</span>
													)}
												</h3>
												<p
													className={cn(
														"flex items-start gap-1.5 text-sm",
														info.warn
															? "text-amber-700 dark:text-amber-300"
															: "text-muted-foreground",
													)}
												>
													{info.warn ? (
														<TriangleAlert
															aria-hidden="true"
															className="mt-0.5 size-4 shrink-0"
														/>
													) : (
														<CircleCheck
															aria-hidden="true"
															className="mt-0.5 size-4 shrink-0"
														/>
													)}
													{info.text}
												</p>
											</div>
											<Button
												type="button"
												variant="ghost"
												size="sm"
												aria-expanded={draft.editing}
												disabled={pending}
												onClick={() => update(draft.id, { editing: !draft.editing })}
											>
												<Pencil />
												{draft.editing ? "Done" : "Edit"}
											</Button>
											<Button
												type="button"
												variant="ghost"
												size="sm"
												disabled={pending}
												onClick={() => setDrafts(drafts.filter(({ id }) => id !== draft.id))}
											>
												<Trash2 />
												Remove
											</Button>
										</div>
										{draft.editing ? (
											<fieldset disabled={pending} className="space-y-3 p-3">
												<div className="grid gap-2 sm:grid-cols-[7rem_14rem_1fr]">
													<Select
														value={draft.kind}
														onValueChange={(kind) => changeKind(draft, kind as TargetKind)}
														disabled={pending}
													>
														<SelectTrigger aria-label="Type" className="w-full capitalize">
															<SelectValue />
														</SelectTrigger>
														<SelectContent>
															{TARGET_KINDS.map((kind) => (
																<SelectItem
																	key={kind}
																	value={kind}
																	className="capitalize"
																>
																	{kind}
																</SelectItem>
															))}
														</SelectContent>
													</Select>
													{!isListed(draft.kind) ? (
														<Input
															value={draft.name}
															onChange={(event) =>
																update(draft.id, { name: event.target.value })
															}
															maxLength={LIMITS.name}
															placeholder={
																draft.kind === "bugfix" ? "What is broken" : "Name"
															}
															aria-label="Name"
														/>
													) : (
														<NamePicker
															value={name}
															onChange={(name) => update(draft.id, { name })}
															noun={draft.kind}
															names={known[draft.kind]}
														/>
													)}
													<Input
														value={draft.note}
														onChange={(event) =>
															update(draft.id, { note: event.target.value })
														}
														maxLength={LIMITS.note}
														placeholder="Note (optional)"
														aria-label="Note"
													/>
												</div>
												<Textarea
													value={draft.body}
													onChange={(event) => update(draft.id, { body: event.target.value })}
													rows={Math.min(24, draft.body.split("\n").length + 3)}
													maxLength={LIMITS.body}
													placeholder="S2: 40% -> 30%"
													aria-label={`Changes for ${name || "new entry"}`}
												/>
											</fieldset>
										) : (
											<ChangeText text={draft.body} className="p-3" />
										)}
									</Card>
								</li>
							)
						})}
					</ul>
				</Step>
			)}

			{drafts.length > 0 && (
				<Card className="sticky bottom-4 z-10 gap-2 p-4 shadow-lg">
					{error}
					<div className="flex flex-wrap items-center justify-between gap-3">
						<p className="text-sm">
							{warnings > 0 && (
								<span className="text-amber-700 dark:text-amber-300">
									{`${warnings} ${warnings === 1 ? "entry needs" : "entries need"} a look. `}
								</span>
							)}
							<span className="text-muted-foreground">
								{`Each change then needs ${required} ${required === 1 ? "approval" : "approvals"}.`}
							</span>
						</p>
						<Button type="button" onClick={save} disabled={pending || incomplete}>
							{pending ? "Submitting" : `Submit ${drafts.length} for review`}
						</Button>
					</div>
				</Card>
			)}
		</div>
	)
}
