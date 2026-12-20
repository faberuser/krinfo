import { Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

interface SearchFormProps {
	q: string
	placeholder: string
	/** Other parts of the address to keep. */
	keep?: Record<string, string | null>
}

/** Searches the page it's on. The words are in the address, so a search can be shared. */
export default function SearchForm({ q, placeholder, keep = {} }: SearchFormProps) {
	return (
		<form role="search" className="flex min-w-0 flex-1 gap-2">
			{Object.entries(keep).map(
				([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />,
			)}
			<Input
				// Start over when the search was cleared elsewhere.
				key={q}
				name="q"
				type="search"
				defaultValue={q}
				maxLength={200}
				placeholder={placeholder}
				aria-label="Search"
				className="max-w-md"
			/>
			<Button variant="outline">
				<Search />
				Search
			</Button>
		</form>
	)
}
