import { Pencil } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import ActionForm from "@/app/balance/components/action-form"
import ChangeText from "@/app/balance/components/change-text"
import { ServerCorrections, TargetControls, refs } from "@/app/balance/components/controls"
import CopyButton from "@/app/balance/components/copy-button"
import { Portrait, Progress, Servers, StageBadge, Time } from "@/app/balance/components/display"
import Shell from "@/app/balance/components/shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { commentAction, reviseAction } from "@/lib/balance/actions"
import { LIMITS } from "@/lib/balance/parse"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { KIND_SUFFIX, implementationText, nextStep } from "@/lib/balance/status"
import { ENVIRONMENT_LABELS, type Environment, type EventView } from "@/lib/balance/types"
import { diffText } from "@/lib/stats/text-diff"

const TEXTAREA =
	"w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"

function describe({ kind, name, revision, detail }: EventView): string {
	const server = ENVIRONMENT_LABELS[detail as Environment]?.toLowerCase()
	const text: Record<string, string> = {
		proposed: `${name} proposed r${revision}`,
		approve: `${name} approved r${revision}`,
		changes: `${name} asked for changes to r${revision}`,
		approved: `r${revision} has enough approvals and is ready to implement`,
		override: `${name} approved r${revision} as owner, without the usual approvals`,
		reopened: `r${revision} went back to review`,
		pass: `${name} said r${revision} works in test`,
		fail: `${name} found a problem with r${revision} in test`,
		closed: `${name} closed r${revision}`,
		deployed: `${name} marked r${revision} on ${server}`,
		undeployed: `${name} undid the mark that r${revision} is on ${server}`,
		comment: `${name} commented on r${revision}`,
	}
	return text[kind] ?? `${name}: ${kind}`
}

/** Events with something written by a person, shown in full. */
const WRITTEN = new Set(["comment", "changes", "fail"])

function Difference({ from, to }: { from: string; to: string }) {
	return (
		<div className="text-sm leading-relaxed break-words whitespace-pre-wrap">
			{diffText(from, to, "en").map((part, index) =>
				part.kind === "same" ? (
					part.text
				) : part.kind === "added" ? (
					<ins key={index} className="rounded bg-green-500/25 px-0.5 no-underline">
						{part.text}
					</ins>
				) : (
					<del key={index} className="rounded bg-red-500/25 px-0.5">
						{part.text}
					</del>
				),
			)}
		</div>
	)
}

export default async function ProposalPage({ params }: { params: Promise<{ key: string }> }) {
	const key = decodeURIComponent((await params).key)
	const path = `/balance/p/${encodeURIComponent(key)}`
	const user = await requireMember(path)
	const store = balanceStore()
	const target = store.target(key)
	if (!target) notFound()
	const required = store.requiredApprovals()
	const revisions = store.revisions(key)
	const line = `Proposal: ${target.key}-r${target.number}`

	return (
		<Shell
			user={user}
			path={path}
			title={
				<span className="flex flex-wrap items-center gap-3">
					<Portrait kind={target.kind} name={target.name} size={48} />
					{target.name}
					{KIND_SUFFIX[target.kind]}
					<StageBadge stage={target.stage} />
				</span>
			}
		>
			<div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem] lg:grid-rows-[auto_1fr]">
				<section className="min-w-0 rounded-lg border bg-card">
					<header className="border-b px-4 py-3">
						<h2 className="font-semibold">Revision {target.number}</h2>
						<p className="text-sm text-muted-foreground">
							Written by {target.authorName}, <Time at={target.createdAt} />, in{" "}
							<Link href={`/balance/rounds/${target.roundId}`} className="underline">
								{target.roundTitle}
							</Link>
						</p>
					</header>
					<div className="space-y-4 p-4">
						{target.note && <p className="text-sm text-muted-foreground">Note: {target.note}</p>}
						<ChangeText text={target.body} />
						<details key={target.number} className="border-t pt-4 text-sm">
							<summary className="flex w-fit cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 font-medium hover:bg-accent">
								<Pencil className="size-4" />
								Edit as revision {target.number + 1}
							</summary>
							<div className="space-y-3 pt-4">
								<p className="text-muted-foreground">
									Saving makes r{target.number + 1}, which needs approval again. Servers keep the
									revision they have until an owner marks the new one.
								</p>
								<ActionForm
									action={reviseAction}
									fields={{ refs: refs([target]) }}
									className="space-y-3"
								>
									<textarea
										name="body"
										defaultValue={target.body}
										required
										maxLength={LIMITS.body}
										rows={Math.min(24, target.body.split("\n").length + 4)}
										aria-label="Changes"
										className={TEXTAREA}
									/>
									<Input
										name="note"
										defaultValue={target.note}
										maxLength={LIMITS.note}
										placeholder="Note (optional)"
										aria-label="Note"
									/>
									<Button size="sm">{`Save as r${target.number + 1}`}</Button>
								</ActionForm>
							</div>
						</details>
					</div>
				</section>

				<aside className="space-y-5 rounded-lg border bg-card p-4 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
					<section className="space-y-3">
						<h2 className="text-sm font-semibold text-muted-foreground">What&apos;s next</h2>
						<p className="font-medium">{nextStep(target, required)}</p>
						<TargetControls target={target} user={user} />
					</section>
					{target.status === "approved" && target.stage === "approved" && (
						<section className="space-y-2 border-t pt-4 text-sm">
							<h2 className="font-semibold">Implementing this?</h2>
							<CopyButton text={implementationText([target])}>Copy the changes</CopyButton>
							<p className="text-muted-foreground">
								Add this line to the commit: <code className="break-all text-foreground">{line}</code>
							</p>
						</section>
					)}
					<section className="space-y-3 border-t pt-4">
						<h2 className="text-sm font-semibold">Progress of r{target.number}</h2>
						<Progress target={target} required={required} />
					</section>
					<section className="space-y-3 border-t pt-4">
						<h2 className="text-sm font-semibold">Revision on each server</h2>
						<Servers target={target} />
						{user.role === "owner" && (
							<details className="text-sm">
								<summary className="cursor-pointer text-muted-foreground">Correct a mistake</summary>
								<div className="pt-3">
									<ServerCorrections target={target} />
								</div>
							</details>
						)}
					</section>
				</aside>

				<div className="min-w-0 space-y-6">
					{revisions.length > 1 && (
						<section className="space-y-2">
							<h2 className="font-semibold">What changed between revisions</h2>
							{revisions.slice(0, -1).map((revision, index) => (
								<details key={revision.number} open={index === 0} className="rounded-lg border p-4">
									<summary className="cursor-pointer text-sm">
										<span className="font-medium">
											{`r${revisions[index + 1].number} to r${revision.number}`}
										</span>{" "}
										<span className="text-muted-foreground">
											by {revision.authorName}, <Time at={revision.createdAt} />
										</span>
									</summary>
									<div className="pt-3">
										<Difference from={revisions[index + 1].body} to={revision.body} />
									</div>
								</details>
							))}
						</section>
					)}

					<section className="space-y-4">
						<h2 className="font-semibold">Comments and history</h2>
						<ActionForm action={commentAction} fields={{ key }} reset className="space-y-2">
							<textarea
								name="text"
								required
								maxLength={LIMITS.comment}
								rows={3}
								placeholder="Write a comment"
								aria-label="Comment"
								className={TEXTAREA}
							/>
							<Button size="sm" variant="outline">
								Add comment
							</Button>
						</ActionForm>
						<ol className="space-y-3">
							{store.events(key).map((event) => {
								const written = WRITTEN.has(event.kind) && event.detail
								return (
									<li
										key={event.id}
										className={written ? "rounded-lg border bg-card p-3 text-sm" : "px-3 text-sm"}
									>
										<p className={written ? "font-medium" : "text-muted-foreground"}>
											{describe(event)}{" "}
											<span className="font-normal text-muted-foreground">
												<Time at={event.createdAt} />
											</span>
										</p>
										{written && (
											<p className="mt-1 break-words whitespace-pre-wrap">{event.detail}</p>
										)}
									</li>
								)
							})}
						</ol>
					</section>
				</div>
			</div>
		</Shell>
	)
}
