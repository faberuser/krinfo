import { notFound, redirect } from "next/navigation"
import Shell from "@/app/balance/components/shell"
import ToolForm from "@/app/balance/tools/components/tool-form"
import { balanceStore, requireEditor } from "@/lib/balance/session"
import { canChangeTool } from "@/lib/balance/tools"

export default async function EditToolPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params
	if (!/^[1-9]\d{0,14}$/.test(id)) notFound()
	const path = `/balance/tools/${id}`
	const user = await requireEditor(`${path}/edit`)
	const tool = balanceStore().tools.tool(Number(id))
	if (!tool) notFound()
	if (!canChangeTool(user, tool)) redirect(path)
	return (
		<Shell user={user} active="/balance/tools" title={`Edit ${tool.title}`}>
			<ToolForm tool={tool} />
		</Shell>
	)
}
