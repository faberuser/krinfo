import Shell from "@/app/balance/components/shell"
import { requireMember } from "@/lib/balance/session"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""

// The KR Meter's own log viewer, kept as one static page in public/meter-viewer. It reads the log in the
// browser and draws hero and skill icons from this site's game art. Nothing is uploaded.
export default async function MeterPage() {
	const user = await requireMember("/balance/meter")
	const assets = `${basePath}/kingsraid-data/assets/`
	return (
		<Shell
			user={user}
			active="/balance/meter"
			title="Meter"
			description="Open a KR Meter log to see the fight: damage per hero and skill, buffs, modifiers and a timeline. The file stays on your computer."
		>
			<iframe
				src={`${basePath}/meter-viewer/index.html?assets=${encodeURIComponent(assets)}`}
				title="KR Meter log viewer"
				// No allow-same-origin: the viewer runs in its own origin, away from the balance board's session.
				sandbox="allow-scripts allow-modals"
				className="w-full h-[calc(100svh-14rem)] min-h-[480px] rounded-lg border"
			/>
		</Shell>
	)
}
