"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { folderPath, folderTree, type DataFolder } from "@/lib/balance/data"

interface FolderSelectProps {
	folders: DataFolder[]
	/** Folders that can't be chosen. */
	except?: ReadonlySet<number>
	/** Sent with a form under this name, as an ID or "none". */
	name?: string
	id?: string
	defaultValue?: number | null
	onChange?: (folder: number | null) => void
	/** What choosing no folder is called. */
	none?: string
}

/** Choose a folder by its full path, since several can have the same name. */
export default function FolderSelect({
	folders,
	except,
	name,
	id,
	defaultValue = null,
	onChange,
	none = "No folder",
}: FolderSelectProps) {
	return (
		<Select
			name={name}
			defaultValue={String(defaultValue ?? "none")}
			onValueChange={(value) => onChange?.(value === "none" ? null : Number(value))}
		>
			<SelectTrigger id={id} aria-label="Folder" className="w-full">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				<SelectItem value="none">{none}</SelectItem>
				{folderTree(folders)
					.filter(({ folder }) => !except?.has(folder.id))
					.map(({ folder }) => (
						<SelectItem key={folder.id} value={String(folder.id)}>
							{folderPath(folders, folder.id)
								.map((each) => each.name)
								.join(" / ")}
						</SelectItem>
					))}
			</SelectContent>
		</Select>
	)
}
