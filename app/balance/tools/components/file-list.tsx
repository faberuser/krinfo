import { Download } from "lucide-react"
import { Time } from "@/app/balance/components/display"
import { Button } from "@/components/ui/button"
import { fileSize, fileUrl, type ToolFile } from "@/lib/balance/tools"

/** A post's files, each with a download button. */
export default function FileList({ files }: { files: ToolFile[] }) {
	return (
		<ul className="divide-y rounded-md border text-sm">
			{files.map((file) => (
				<li key={file.id} className="flex items-center gap-3 px-3 py-2">
					<div className="min-w-0 flex-1">
						<p className="font-medium break-words">{file.name}</p>
						<p className="text-xs text-muted-foreground">
							{fileSize(file.size)}, uploaded by {file.uploaderName}, <Time at={file.createdAt} />
						</p>
					</div>
					<Button asChild size="sm" variant="outline">
						<a href={fileUrl(file.id)} download={file.name} aria-label={`Download ${file.name}`}>
							<Download />
							Download
						</a>
					</Button>
				</li>
			))}
		</ul>
	)
}
