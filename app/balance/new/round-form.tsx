"use client"

import { CircleCheck, Pencil, Trash2, TriangleAlert } from "lucide-react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"
import ChangeText from "@/app/balance/components/change-text"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { addRoundAction } from "@/lib/balance/actions"
import {
	LIMITS,
	canonicalName,
	parseProposals,
	targetKey,
	type KnownNames,
	type ProposalEntry,
	type TargetKind,
} from "@/lib/balance/parse"
import { STAGE_LABELS, type Stage } from "@/lib/balance/types"
import { cn } from "@/lib/utils"

type Existing = Record<string, { number: number; stage: Stage; authorName: string }>
type Draft = ProposalEntry & { id: number; editing: boolean }

const FIELD =
	"w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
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
		return { text: "Not a known hero or boss. Check the spelling, or keep it as Other.", warn: true }
	if (!known[entry.kind].includes(name))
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
		<section className="space-y-3 rounded-lg border bg-card p-4">
			<div>
				<h2 className="font-semibold">
					{number}. {title}
				</h2>
				<p className="text-sm text-muted-foreground">{hint}</p>
			</div>
			{children}
		</section>
	)
}

interface RoundFormProps {
	known: KnownNames
	existing: Existing
	suggestedTitle: string
	required: number
}

export default function RoundForm({ known, existing, suggestedTitle, required }: RoundFormProps) {
	const router = useRouter()
	const [title, setTitle] = useState(suggestedTitle)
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
			setMessage("No hero or boss found. Put each name on its own line, followed by its changes.")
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

	function save() {
		const entries = drafts.map(({ kind, name, note, body }) => {
			const canonical = canonicalName(kind, name, known)
			const expected = existing[targetKey(kind, canonical)]?.number ?? 0
			return { kind, name: canonical, note, body, expected }
		})
		startTransition(async () => {
			try {
				const result = await addRoundAction(title, entries)
				if (result.roundId) router.push(`/balance/rounds/${result.roundId}`)
				else setMessage(result.error)
			} catch {
				setMessage("The site couldn't be reached. Your text is still here, so try again.")
			}
		})
	}

	const checked = drafts.map((draft) => ({ draft, info: notice(draft, existing, known) }))
	const warnings = checked.filter(({ info }) => info.warn).length
	const incomplete = drafts.some((draft) => !draft.name.trim() || !draft.body.trim())
	const error = message && (
		<p role="alert" className="text-sm text-destructive">
			{message}
		</p>
	)

	return (
		<div className="space-y-4">
			<Step number={1} title="Name the round" hint="So the team can find this batch later.">
				<Input
					value={title}
					onChange={(event) => setTitle(event.target.value)}
					maxLength={LIMITS.title}
					aria-label="Round name"
					className="max-w-md"
				/>
			</Step>

			<Step
				number={2}
				title="Paste the Discord post"
				hint="Use the same format as now: a name, then its changes in a code block. It gets split into one entry per hero or boss."
			>
				<textarea
					value={post}
					onChange={(event) => setPost(event.target.value)}
					rows={drafts.length ? 3 : 10}
					placeholder={EXAMPLE}
					aria-label="Discord post"
					className={cn(FIELD, "font-mono")}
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
					<div role="status" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
						<p className="font-medium">This text wasn&apos;t under a name, so it&apos;s left out:</p>
						<p className="whitespace-pre-wrap text-muted-foreground">{ignored.join("\n")}</p>
					</div>
				)}
			</Step>

			<datalist id="balance-names">
				{[...new Set([...known.hero, ...known.boss])].map((name) => (
					<option key={name} value={name} />
				))}
			</datalist>

			{drafts.length > 0 && (
				<Step
					number={3}
					title={`Check the ${drafts.length === 1 ? "entry" : `${drafts.length} entries`}`}
					hint="Make sure each one is under the right name. You can edit or remove them before submitting."
				>
					<ul className="space-y-3">
						{checked.map(({ draft, info }) => {
							const name = canonicalName(draft.kind, draft.name, known)
							const src =
								draft.kind === "hero" && known.hero.includes(name)
									? `/kingsraid-data/assets/heroes/${name}/ico.png`
									: draft.kind === "boss" && known.boss.includes(name)
										? `/kingsraid-data/assets/bosses/${name}.png`
										: null
							return (
								<li
									key={draft.id}
									className={cn("rounded-lg border", info.warn && "border-amber-500/60")}
								>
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
											<span aria-hidden="true" className="size-9 rounded-md bg-muted" />
										)}
										<div className="min-w-0 flex-1">
											<h3 className="font-medium">
												{name || "New entry"}
												{draft.kind === "boss" && " (boss)"}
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
											<div className="grid gap-2 sm:grid-cols-[12rem_7rem_1fr]">
												<Input
													value={draft.name}
													onChange={(event) => update(draft.id, { name: event.target.value })}
													list="balance-names"
													maxLength={LIMITS.name}
													placeholder="Name"
													aria-label="Name"
												/>
												<select
													value={draft.kind}
													onChange={(event) =>
														update(draft.id, { kind: event.target.value as TargetKind })
													}
													aria-label="Type"
													className={cn(FIELD, "h-9 py-1 [&>option]:bg-background")}
												>
													<option value="hero">Hero</option>
													<option value="boss">Boss</option>
													<option value="other">Other</option>
												</select>
												<Input
													value={draft.note}
													onChange={(event) => update(draft.id, { note: event.target.value })}
													maxLength={LIMITS.note}
													placeholder="Note (optional)"
													aria-label="Note"
												/>
											</div>
											<textarea
												value={draft.body}
												onChange={(event) => update(draft.id, { body: event.target.value })}
												rows={Math.min(24, draft.body.split("\n").length + 3)}
												maxLength={LIMITS.body}
												placeholder="S2: 40% -> 30%"
												aria-label={`Changes for ${name || "new entry"}`}
												className={FIELD}
											/>
										</fieldset>
									) : (
										<ChangeText text={draft.body} className="p-3" />
									)}
								</li>
							)
						})}
					</ul>
				</Step>
			)}

			{drafts.length > 0 && (
				<div className="sticky bottom-4 z-10 space-y-2 rounded-lg border bg-background p-4 shadow-lg">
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
						<Button type="button" onClick={save} disabled={pending || !title.trim() || incomplete}>
							{pending ? "Submitting" : `Submit ${drafts.length} for review`}
						</Button>
					</div>
				</div>
			)}
		</div>
	)
}
