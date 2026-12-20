import { Pencil, Trash2 } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Time } from "@/app/balance/components/display"
import Shell from "@/app/balance/components/shell"
import WrittenText from "@/app/balance/components/written-text"
import DeleteTool from "@/app/balance/tools/components/delete-tool"
import FileList from "@/app/balance/tools/components/file-list"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { canChangeTool } from "@/lib/balance/tools"

export default async function ToolPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params
	if (!/^[1-9]\d{0,14}$/.test(id)) notFound()
	const path = `/balance/tools/${id}`
	const user = await requireMember(path)
	const tool = balanceStore().tools.tool(Number(id))
	if (!tool) notFound()
	return (
		<Shell
			user={user}
			active="/balance/tools"
			path={path}
			title={<span className="break-words">{tool.title}</span>}
			description={
				<>
					Posted by {tool.authorName}, <Time at={tool.createdAt} />
					{tool.editedAt !== null && (
						<>
							. Edited by {tool.editorName}, <Time at={tool.editedAt} />
						</>
					)}
				</>
			}
		>
			<Card>
				<CardContent className="space-y-5">
					{tool.body && <WrittenText text={tool.body} />}
					{tool.files.length > 0 && <FileList files={tool.files} />}
					{!tool.body && !tool.files.length && (
						<p className="text-sm text-muted-foreground">This post has no description or files yet.</p>
					)}
					{canChangeTool(user, tool) && (
						<div className="flex flex-wrap gap-2 border-t pt-5">
							<Button asChild size="sm" variant="outline">
								<Link href={`${path}/edit`}>
									<Pencil />
									Edit
								</Link>
							</Button>
							<DeleteTool id={tool.id}>
								<Trash2 />
								Delete
							</DeleteTool>
						</div>
					)}
				</CardContent>
			</Card>
		</Shell>
	)
}
