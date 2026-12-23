import Notice from "@/app/balance/components/notice"
import { Progress } from "@/components/ui/progress"

const NEARLY_FULL = 0.9
const MB = 1024 * 1024

function size(bytes: number): string {
	if (bytes > 0 && bytes < MB) return "less than 1 MB"
	if (bytes < 1000 * MB) return `${Math.round(bytes / MB)} MB`
	return `${Number((bytes / MB / 1024).toFixed(2))} GB`
}

/** How much of their storage someone's fights take up. */
export default function StorageUse({ bytes, count, limit }: { bytes: number; count: number; limit: number }) {
	const share = Math.min(1, bytes / limit)
	return (
		<div className="space-y-2 text-sm">
			<p>
				Your storage: {count} {count === 1 ? "fight" : "fights"}, {size(bytes)} of {size(limit)}
			</p>
			<Progress value={share * 100} aria-label="Storage used" className="max-w-sm" />
			{share >= NEARLY_FULL && (
				<Notice kind="warning" title={share < 1 ? "Your storage is nearly full" : "Your storage is full"}>
					{share < 1 ? "Once it's full, new uploads will be refused" : "New uploads will be refused"} until you
					delete some of your fights below. Nothing is deleted automatically.
				</Notice>
			)}
		</div>
	)
}
