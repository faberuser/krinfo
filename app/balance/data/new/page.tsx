import Shell from "@/app/balance/components/shell"
import EntryForm from "@/app/balance/data/components/entry-form"
import { dataPath, readFilters } from "@/lib/balance/data"
import { dataChoices } from "@/lib/balance/data-choices"
import { balanceStore, requireEditor } from "@/lib/balance/session"

interface NewEntryPageProps {
	searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** The address can already choose a folder and a hero or boss. */
export default async function NewEntryPage({ searchParams }: NewEntryPageProps) {
	const { folder, subject } = readFilters(await searchParams)
	const query = new URLSearchParams({ ...(folder && { folder: String(folder) }), ...(subject && { subject }) })
	const user = await requireEditor(query.size ? `/balance/data/new?${query}` : "/balance/data/new")
	const store = balanceStore()
	const folders = store.data.folders()
	const choices = await dataChoices(store)
	const folderId = folders.find(({ id }) => id === folder)?.id ?? null
	return (
		<Shell
			user={user}
			active="/balance/data"
			title="Add entry"
			description="Text, images or both. Everyone on the team can see it, and editors can change it."
		>
			<EntryForm
				{...choices}
				folders={folders}
				folderId={folderId}
				subjects={choices.knownSubjects.filter(({ key }) => key === subject)}
				back={dataPath({ folder: folderId, subject })}
			/>
		</Shell>
	)
}
