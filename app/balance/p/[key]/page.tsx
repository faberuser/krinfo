import { notFound } from "next/navigation"
import ActionForm from "@/app/balance/components/action-form"
import ChangeText from "@/app/balance/components/change-text"
import { ServerCorrections, TargetControls, refs } from "@/app/balance/components/controls"
import CommentForm from "@/app/balance/components/comment-form"
import CopyButton from "@/app/balance/components/copy-button"
import { Portrait, Progress, Servers, StageBadge, Time } from "@/app/balance/components/display"
import Difference from "@/app/balance/components/difference"
import Gallery from "@/app/balance/components/gallery"
import Disclosure from "@/app/balance/components/disclosure"
import Shell from "@/app/balance/components/shell"
import DataAbout from "@/app/balance/data/components/data-about"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { reviseAction } from "@/lib/balance/actions"
import { LIMITS } from "@/lib/balance/parse"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { KIND_SUFFIX, canEdit, implementationText, nextStep } from "@/lib/balance/status"
import { ENVIRONMENT_LABELS, type Environment, type EventView } from "@/lib/balance/types"

function describe({ kind, name, revision, detail }: EventView): string {
	const server = ENVIRONMENT_LABELS[detail as Environment]?.toLowerCase()
	const text: Record<string, string> = {
		"proposed": `${name} proposed r${revision}`,
		"approve": `${name} approved r${revision}`,
		"changes": `${name} asked for changes to r${revision}`,
		"approved": `r${revision} has enough approvals and is ready to implement`,
		"override": `${name} approved r${revision} as owner, without the usual approvals`,
		"release": `${name} approved r${revision} for release`,
		"released": `r${revision} has enough approvals to go to staging and live`,
		"release-override": `${name} approved the release of r${revision} as owner, without the usual approvals`,
		"unreleased": `r${revision} lost its release approval because of the problem`,
		"reopened": `r${revision} went back to review`,
		"pass": `${name} said r${revision} works in test`,
		"fail": `${name} found a problem with r${revision} in test`,
		"closed": `${name} closed r${revision}`,
		"deployed": `${name} marked r${revision} on ${server}`,
		"auto-deployed": `r${revision} was marked on test, because pull request #${detail} was deployed`,
		"undeployed": `${name} undid the mark that r${revision} is on ${server}`,
		"comment": `${name} commented on r${revision}`,
	}
	return text[kind] ?? `${name}: ${kind}`
}

/** Events with something written by a person, shown in full. */
const WRITTEN = new Set(["comment", "changes", "fail"])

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
				<Card className="min-w-0">
					<CardHeader className="border-b">
						<CardTitle>
							<h2>Revision {target.number}</h2>
						</CardTitle>
						<CardDescription>
							Written by {target.authorName}, <Time at={target.createdAt} />
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						{target.note && <p className="text-sm text-muted-foreground">Note: {target.note}</p>}
						<ChangeText text={target.body} />
						{canEdit(user) && (
							<>
								<Separator />
								<Disclosure
									key={target.number}
									title={`Edit as revision ${target.number + 1}`}
									variant="outline"
									className="text-sm"
								>
									<div className="space-y-3">
										<p className="text-muted-foreground">
											Saving makes r{target.number + 1}, which needs approval again. Servers keep
											the revision they have until an owner marks the new one.
										</p>
										<ActionForm
											action={reviseAction}
											fields={{ refs: refs([target]) }}
											className="space-y-3"
										>
											<Textarea
												name="body"
												defaultValue={target.body}
												required
												maxLength={LIMITS.body}
												rows={Math.min(24, target.body.split("\n").length + 4)}
												aria-label="Changes"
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
								</Disclosure>
							</>
						)}
					</CardContent>
				</Card>

				<aside className="lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
					<Card>
						<CardContent className="space-y-5">
							<section className="space-y-3">
								<h2 className="text-sm font-semibold text-muted-foreground">What&apos;s next</h2>
								<p className="font-medium">{nextStep(target, required)}</p>
								<TargetControls target={target} user={user} />
							</section>
							{target.status === "approved" && target.stage === "approved" && (
								<>
									<Separator />
									<section className="space-y-2 text-sm">
										<h2 className="font-semibold">Implementing this?</h2>
										<CopyButton text={implementationText([target])}>Copy the changes</CopyButton>
										<p className="text-muted-foreground">
											Start the commit with &quot;{target.name.toLowerCase()}&quot;, or put this
											line in the pull request:{" "}
											<code className="break-all text-foreground">{line}</code>. The Discord bot
											then marks it as in test once it&apos;s deployed there.
										</p>
									</section>
								</>
							)}
							<Separator />
							<section className="space-y-3">
								<h2 className="text-sm font-semibold">Progress of r{target.number}</h2>
								<Progress target={target} required={required} />
							</section>
							<Separator />
							<section className="space-y-3">
								<h2 className="text-sm font-semibold">Revision on each server</h2>
								<Servers target={target} />
								{user.role === "owner" && (
									<Disclosure title="Correct a mistake" className="text-sm">
										<ServerCorrections target={target} />
									</Disclosure>
								)}
							</section>
						</CardContent>
					</Card>
				</aside>

				<div className="min-w-0 space-y-6">
					<DataAbout target={target} user={user} />
					{revisions.length > 1 && (
						<section className="space-y-2">
							<h2 className="font-semibold">What changed between revisions</h2>
							{revisions.slice(0, -1).map((revision, index) => (
								<Card key={revision.number} className="py-3 shadow-none">
									<CardContent className="px-3">
										<Disclosure
											defaultOpen={index === 0}
											title={
												<span>
													<span className="font-medium">
														{`r${revisions[index + 1].number} to r${revision.number}`}
													</span>{" "}
													<span className="text-muted-foreground">
														by {revision.authorName}, <Time at={revision.createdAt} />
													</span>
												</span>
											}
										>
											<div className="px-3 pb-1">
												<Difference from={revisions[index + 1]} to={revision} />
											</div>
										</Disclosure>
									</CardContent>
								</Card>
							))}
						</section>
					)}

					<section className="space-y-4">
						<h2 className="font-semibold">Comments and history</h2>
						{canEdit(user) && <CommentForm target={key} />}
						<ol className="space-y-3">
							{store.events(key).map((event) => {
								const written = WRITTEN.has(event.kind) && (event.detail || event.images.length > 0)
								const entry = (
									<>
										<p className={written ? "font-medium" : "text-muted-foreground"}>
											{describe(event)}{" "}
											<span className="font-normal text-muted-foreground">
												<Time at={event.createdAt} />
											</span>
										</p>
										{written && event.detail && (
											<p className="mt-1 break-words whitespace-pre-wrap">{event.detail}</p>
										)}
										{event.images.length > 0 && (
											<div className="mt-3">
												<Gallery images={event.images} />
											</div>
										)}
									</>
								)
								return (
									<li key={event.id} className="text-sm">
										{written ? (
											<Card className="py-3 shadow-none">
												<CardContent className="px-3">{entry}</CardContent>
											</Card>
										) : (
											<div className="px-3">{entry}</div>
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
