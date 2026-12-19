"use client"

import { FolderPlus, Pencil, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import ActionForm from "@/app/balance/components/action-form"
import FolderSelect from "@/app/balance/data/components/folder-select"
import FormDialog from "@/app/balance/data/components/form-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { addFolderAction, deleteFolderAction, editFolderAction } from "@/lib/balance/actions"
import { DATA_LIMITS, dataPath, folderScope, type DataFolder } from "@/lib/balance/data"

interface FolderControlsProps {
	folders: DataFolder[]
	/** The folder being looked at. */
	current: DataFolder | null
	/** Whether the current folder has no entries or folders in it. */
	empty: boolean
}

function FolderFields({
	folders,
	folder,
	parent,
}: {
	folders: DataFolder[]
	folder?: DataFolder
	parent: number | null
}) {
	return (
		<>
			<div className="space-y-2">
				<Label htmlFor="folder-name">Name</Label>
				<Input
					id="folder-name"
					name="name"
					defaultValue={folder?.name}
					required
					maxLength={DATA_LIMITS.folder}
					autoComplete="off"
				/>
			</div>
			<div className="space-y-2">
				<Label htmlFor="folder-parent">Inside</Label>
				<FolderSelect
					id="folder-parent"
					name="folder"
					folders={folders}
					except={folder && folderScope(folders, folder.id)}
					defaultValue={parent}
					none="Top level"
				/>
			</div>
		</>
	)
}

/** Add a folder, or change the one being looked at. */
export default function FolderControls({ folders, current, empty }: FolderControlsProps) {
	const router = useRouter()
	return (
		<div className="flex flex-wrap gap-1">
			<FormDialog
				trigger={
					<Button size="sm" variant="ghost">
						<FolderPlus />
						New folder
					</Button>
				}
				title="New folder"
				description="Folders can contain other folders."
				confirm="Create folder"
				action={addFolderAction}
				fields={{}}
			>
				<FolderFields folders={folders} parent={current?.id ?? null} />
			</FormDialog>
			{current && (
				<FormDialog
					trigger={
						<Button size="sm" variant="ghost">
							<Pencil />
							Rename or move
						</Button>
					}
					title={`Change ${current.name}`}
					description="Everything in the folder stays in it."
					confirm="Save folder"
					action={editFolderAction}
					fields={{ id: String(current.id) }}
				>
					<FolderFields folders={folders} folder={current} parent={current.parentId} />
				</FormDialog>
			)}
			{current && empty && (
				<ActionForm
					action={deleteFolderAction}
					fields={{ id: String(current.id) }}
					onDone={() => router.push(dataPath({ folder: current.parentId }))}
					ask={{
						title: `Delete the folder ${current.name}?`,
						description: "It's empty, so no entries are lost.",
						confirm: "Delete folder",
					}}
				>
					<Button size="sm" variant="ghost">
						<Trash2 />
						Delete folder
					</Button>
				</ActionForm>
			)}
		</div>
	)
}
