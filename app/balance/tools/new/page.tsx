import Shell from "@/app/balance/components/shell"
import ToolForm from "@/app/balance/tools/components/tool-form"
import { requireEditor } from "@/lib/balance/session"

export default async function NewToolPage() {
	const user = await requireEditor("/balance/tools/new")
	return (
		<Shell
			user={user}
			active="/balance/tools"
			title="Post a tool"
			description="Everyone on the team can download the files. You, approvers and owners can change the post."
		>
			<ToolForm />
		</Shell>
	)
}
