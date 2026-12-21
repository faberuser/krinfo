import Shell from "@/app/balance/components/shell"
import MeterBoard from "@/app/balance/meter/components/meter-board"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { canEdit } from "@/lib/balance/status"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""

// The KR Meter's own log viewer, kept as one static page in public/meter-viewer. It reads the log in the
// browser and draws hero and skill icons from this site's game art. Fights come from the KR Meter app
// (uploaded with a key made here) or from a file the person opens.
export default async function MeterPage() {
	const user = await requireMember("/balance/meter")
	const store = balanceStore().meter
	const assets = `${basePath}/kingsraid-data/assets/`
	return (
		<Shell
			user={user}
			active="/balance/meter"
			title="Meter"
			description="Fights recorded with KR Meter: damage per hero and skill, buffs, modifiers and a timeline. Connect your meter to upload them as you play, or open a log file."
		>
			<MeterBoard
				logs={store.logs()}
				keys={canEdit(user) ? store.keys(user.id) : null}
				userId={user.id}
				isOwner={user.role === "owner"}
				siteUrl={balanceConfig()!.siteUrl}
				basePath={basePath}
				viewerSrc={`${basePath}/meter-viewer/index.html?assets=${encodeURIComponent(assets)}`}
				now={new Date().getTime()}
			/>
		</Shell>
	)
}
