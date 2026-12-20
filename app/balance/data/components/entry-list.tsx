"use client"

import { FolderInput, RotateCcw, Tag, Trash2 } from "lucide-react"
import { useState, type ReactNode } from "react"
import ActionForm from "@/app/balance/components/action-form"
import FolderSelect from "@/app/balance/data/components/folder-select"
import FormDialog from "@/app/balance/data/components/form-dialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
	moveEntriesAction,
	purgeEntriesAction,
	restoreEntriesAction,
	tagEntriesAction,
	trashEntriesAction,
} from "@/lib/balance/actions"
import { DATA_LIMITS, type DataFolder } from "@/lib/balance/data"
import { cn } from "@/lib/utils"

interface EntryListProps {
	items: { id: number; title: string; content: ReactNode }[]
	view: "grid" | "list"
	folders: DataFolder[]
	canEdit: boolean
	/** These entries are in the trash. */
	trash?: boolean
	/** May delete entries in the trash for good. */
	canPurge?: boolean
}

const entries = (count: number) => `${count} ${count === 1 ? "entry" : "entries"}`

/** Entries that can be ticked to move, tag or delete several at once. */
export default function EntryList({ items, view, folders, canEdit, trash, canPurge }: EntryListProps) {
	const [picked, setPicked] = useState<ReadonlySet<number>>(new Set())
	const chosen = items.filter(({ id }) => picked.has(id))
	const all = chosen.length > 0 && chosen.length === items.length
	const fields = { ids: chosen.map(({ id }) => id).join(",") }
	const clear = () => setPicked(new Set())

	function toggle(id: number) {
		const changed = new Set(picked)
		if (!changed.delete(id)) changed.add(id)
		setPicked(changed)
	}

	const box = ({ id, title }: { id: number; title: string }) => (
		<Checkbox checked={picked.has(id)} onCheckedChange={() => toggle(id)} aria-label={`Select ${title}`} />
	)

	return (
		<div className="space-y-2">
			{canEdit && (
				<Card
					className={cn(
						"min-h-12 flex-row flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm",
						chosen.length > 0 ? "sticky top-2 z-20 shadow-lg" : "shadow-none",
					)}
				>
					<Label className="cursor-pointer gap-3 font-normal">
						<Checkbox
							checked={all || (chosen.length > 0 && "indeterminate")}
							onCheckedChange={() => setPicked(new Set(all ? [] : items.map(({ id }) => id)))}
							aria-label="Select all on this page"
						/>
						<span className={cn(!chosen.length && "text-muted-foreground")}>
							{chosen.length ? `${chosen.length} selected` : "Select all, or tick the ones you want"}
						</span>
					</Label>
					{chosen.length > 0 && (
						<div className="flex flex-wrap items-start gap-2">
							{trash ? (
								<ActionForm action={restoreEntriesAction} fields={fields} onDone={clear}>
									<Button size="sm">
										<RotateCcw />
										{`Restore ${chosen.length}`}
									</Button>
								</ActionForm>
							) : (
								<>
									<FormDialog
										trigger={
											<Button size="sm" variant="outline">
												<FolderInput />
												Move
											</Button>
										}
										title={`Move ${entries(chosen.length)}`}
										description="Choose the folder to put them in."
										confirm="Move"
										action={moveEntriesAction}
										fields={fields}
										onDone={clear}
									>
										<FolderSelect name="folder" folders={folders} />
									</FormDialog>
									<FormDialog
										trigger={
											<Button size="sm" variant="outline">
												<Tag />
												Add tag
											</Button>
										}
										title={`Tag ${entries(chosen.length)}`}
										description="The tags they already have stay."
										confirm="Add tag"
										action={tagEntriesAction}
										fields={fields}
										onDone={clear}
									>
										<Input
											name="tag"
											required
											maxLength={DATA_LIMITS.tag}
											placeholder="Tag"
											aria-label="Tag"
											autoComplete="off"
										/>
									</FormDialog>
									<ActionForm
										action={trashEntriesAction}
										fields={fields}
										onDone={clear}
										ask={{
											title: `Delete ${entries(chosen.length)}?`,
											description: "They go to the trash, where they can be restored.",
											confirm: "Move to trash",
										}}
									>
										<Button size="sm" variant="outline">
											<Trash2 />
											Delete
										</Button>
									</ActionForm>
								</>
							)}
							{trash && canPurge && (
								<ActionForm
									action={purgeEntriesAction}
									fields={fields}
									onDone={clear}
									ask={{
										title: `Delete ${entries(chosen.length)} for good?`,
										description: "Their text and images can't be restored after this.",
										confirm: "Delete for good",
									}}
								>
									<Button size="sm" variant="destructive">
										<Trash2 />
										Delete for good
									</Button>
								</ActionForm>
							)}
						</div>
					)}
				</Card>
			)}
			{view === "grid" ? (
				<ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
					{items.map((item) => (
						<li key={item.id}>
							<Card
								className={cn(
									"group relative h-full gap-0 overflow-hidden py-0 shadow-none",
									picked.has(item.id) && "border-primary bg-accent/40",
								)}
							>
								{canEdit && (
									<Label className="absolute top-0 right-0 z-10 cursor-pointer p-2">
										<span className="rounded-sm bg-background p-1 shadow">{box(item)}</span>
									</Label>
								)}
								{item.content}
							</Card>
						</li>
					))}
				</ul>
			) : (
				<Card className="gap-0 overflow-hidden py-0 shadow-none">
					<ul className="divide-y">
						{items.map((item) => (
							<li
								key={item.id}
								className={cn("flex hover:bg-accent/50", picked.has(item.id) && "bg-accent/40")}
							>
								{canEdit && (
									<Label className="shrink-0 cursor-pointer self-stretch pl-4">{box(item)}</Label>
								)}
								<div className="min-w-0 flex-1">{item.content}</div>
							</li>
						))}
					</ul>
				</Card>
			)}
		</div>
	)
}
