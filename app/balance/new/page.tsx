import Shell from "@/app/balance/components/shell"
import ProposeForm from "@/app/balance/new/propose-form"
import { knownNames } from "@/lib/balance/names"
import { balanceStore, requireEditor } from "@/lib/balance/session"

export default async function ProposePage() {
	const user = await requireEditor("/balance/new")
	const store = balanceStore()
	const existing = Object.fromEntries(
		store.targets().map(({ key, number, stage, authorName }) => [key, { number, stage, authorName }]),
	)
	return (
		<Shell
			user={user}
			active="/balance/new"
			title="Propose changes"
			description="Propose one or more balance changes. Each is reviewed and released on its own."
		>
			<ProposeForm known={await knownNames()} existing={existing} required={store.requiredApprovals()} />
		</Shell>
	)
}
