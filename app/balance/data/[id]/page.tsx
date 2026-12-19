import { Pencil, RotateCcw, Trash2 } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Fragment } from "react"
import ActionForm from "@/app/balance/components/action-form"
import { Portrait, StageBadge, Time } from "@/app/balance/components/display"
import Notice from "@/app/balance/components/notice"
import Shell from "@/app/balance/components/shell"
import Gallery from "@/app/balance/data/components/gallery"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { restoreEntriesAction, trashEntriesAction } from "@/lib/balance/actions"
import { dataPath, folderPath } from "@/lib/balance/data"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { KIND_SUFFIX, canEdit } from "@/lib/balance/status"

/** Text as it was written, with web addresses made into links. */
function Text({ text }: { text: string }) {
	return (
		<p className="leading-relaxed break-words whitespace-pre-wrap">
			{text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/).map((part, index) =>
				index % 2 ? (
					<a
						key={index}
						href={part}
						target="_blank"
						rel="noreferrer"
						className="underline underline-offset-4"
					>
						{part}
					</a>
				) : (
					<Fragment key={index}>{part}</Fragment>
				),
			)}
		</p>
	)
}

export default async function EntryPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params
	if (!/^[1-9]\d{0,14}$/.test(id)) notFound()
	const path = `/balance/data/${id}`
	const user = await requireMember(path)
	const store = balanceStore()
	const entry = store.data.entry(Number(id))
	if (!entry) notFound()
	const folder = folderPath(store.data.folders(), entry.folderId)
	const targets = new Map(store.targets().map((target) => [target.key, target]))
	const fields = { ids: id }

	return (
		<Shell
			user={user}
			active="/balance/data"
			path={path}
			title={<span className="break-words">{entry.title}</span>}
			description={
				<>
					Added by {entry.authorName}, <Time at={entry.createdAt} />
					{entry.editedAt !== null && (
						<>
							. Edited by {entry.editorName}, <Time at={entry.editedAt} />
						</>
					)}
				</>
			}
		>
			{entry.deletedAt !== null && (
				<Notice kind="warning" title={`${entry.deletedByName} moved this entry to the trash.`}>
					{canEdit(user) && (
						<ActionForm action={restoreEntriesAction} fields={fields}>
							<Button size="sm" variant="outline" className="mt-1">
								<RotateCcw />
								Restore
							</Button>
						</ActionForm>
					)}
				</Notice>
			)}
			<div className="grid items-start gap-6 lg:grid-cols-[1fr_18rem]">
				<Card className="min-w-0">
					<CardContent className="space-y-5">
						{entry.body && <Text text={entry.body} />}
						{entry.images.length > 0 && <Gallery images={entry.images} />}
						{!entry.body && !entry.images.length && (
							<p className="text-sm text-muted-foreground">This entry has no text or images yet.</p>
						)}
					</CardContent>
				</Card>
				<Card className="lg:sticky lg:top-4">
					<CardContent className="space-y-5 text-sm">
						{canEdit(user) && entry.deletedAt === null && (
							<div className="flex flex-wrap gap-2">
								<Button asChild size="sm">
									<Link href={`${path}/edit`}>
										<Pencil />
										Edit
									</Link>
								</Button>
								<ActionForm
									action={trashEntriesAction}
									fields={fields}
									ask={{
										title: "Delete this entry?",
										description: "It goes to the trash, where it can be restored.",
										confirm: "Move to trash",
									}}
								>
									<Button size="sm" variant="outline">
										<Trash2 />
										Delete
									</Button>
								</ActionForm>
							</div>
						)}
						<section className="space-y-2">
							<h2 className="font-semibold">Folder</h2>
							<Link
								href={dataPath({ folder: entry.folderId ?? "none" })}
								className="break-words underline underline-offset-4"
							>
								{folder.map(({ name }) => name).join(" / ") || "Not in a folder"}
							</Link>
						</section>
						{entry.subjects.length > 0 && (
							<section className="space-y-2">
								<h2 className="font-semibold">About</h2>
								<ul className="space-y-2">
									{entry.subjects.map(({ key, kind, name }) => {
										const target = targets.get(key)
										return (
											<li key={key} className="flex items-center gap-2">
												<Portrait kind={kind} name={name} size={28} />
												<Link
													href={dataPath({ subject: key })}
													className="min-w-0 truncate underline underline-offset-4"
												>
													{name}
													{KIND_SUFFIX[kind]}
												</Link>
												{target && (
													<Link
														href={`/balance/p/${encodeURIComponent(key)}`}
														aria-label={`Proposal for ${name}`}
														title="Open the proposal"
														className="ml-auto"
													>
														<StageBadge stage={target.stage} />
													</Link>
												)}
											</li>
										)
									})}
								</ul>
							</section>
						)}
						{entry.tags.length > 0 && (
							<section className="space-y-2">
								<h2 className="font-semibold">Tags</h2>
								<ul className="flex flex-wrap gap-1">
									{entry.tags.map((tag) => (
										<li key={tag}>
											<Badge asChild variant="outline">
												<Link href={dataPath({ tag })}>#{tag}</Link>
											</Badge>
										</li>
									))}
								</ul>
							</section>
						)}
					</CardContent>
				</Card>
			</div>
		</Shell>
	)
}
