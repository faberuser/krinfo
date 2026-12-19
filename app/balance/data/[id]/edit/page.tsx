import { notFound, redirect } from "next/navigation"
import Shell from "@/app/balance/components/shell"
import EntryForm from "@/app/balance/data/components/entry-form"
import { dataChoices } from "@/lib/balance/data-choices"
import { balanceStore, requireEditor } from "@/lib/balance/session"

export default async function EditEntryPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params
	if (!/^[1-9]\d{0,14}$/.test(id)) notFound()
	const path = `/balance/data/${id}`
	const user = await requireEditor(`${path}/edit`)
	const store = balanceStore()
	const entry = store.data.entry(Number(id))
	if (!entry) notFound()
	if (entry.deletedAt !== null) redirect(path)
	return (
		<Shell user={user} active="/balance/data" title={`Edit ${entry.title}`}>
			<EntryForm {...await dataChoices(store)} entry={entry} folders={store.data.folders()} back={path} />
		</Shell>
	)
}
