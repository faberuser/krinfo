import Nothing from "@/app/balance/components/nothing"
import Shell from "@/app/balance/components/shell"
import EntryList from "@/app/balance/data/components/entry-list"
import EntrySummary from "@/app/balance/data/components/entry-summary"
import FolderTree from "@/app/balance/data/components/folder-tree"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { canEdit } from "@/lib/balance/status"

export default async function TrashPage() {
	const user = await requireMember("/balance/data/trash")
	const store = balanceStore().data
	const folders = store.folders()
	const trashed = store.trashed()
	return (
		<Shell
			user={user}
			active="/balance/data"
			title="Trash"
			description="Deleted entries stay here until someone restores them, or an approver or owner deletes them for good."
		>
			<div className="grid items-start gap-6 lg:grid-cols-[15rem_1fr]">
				<FolderTree folders={folders} entries={store.entries()} trashed={trashed.length} />
				{trashed.length ? (
					<EntryList
						view="list"
						trash
						folders={folders}
						canEdit={canEdit(user)}
						canPurge={user.role === "owner" || user.role === "approver"}
						items={trashed.map((entry) => ({
							id: entry.id,
							title: entry.title,
							content: <EntrySummary entry={entry} folders={folders} view="list" />,
						}))}
					/>
				) : (
					<Nothing text="The trash is empty." />
				)}
			</div>
		</Shell>
	)
}
