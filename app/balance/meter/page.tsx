import Shell from "@/app/balance/components/shell"
import MeterBoard from "@/app/balance/meter/components/meter-board"
import { meterPath, readMeterParams } from "@/app/balance/meter/components/meter-path"
import { balanceConfig } from "@/lib/balance/config"
import { METER_LIMITS } from "@/lib/balance/meter"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { canEdit } from "@/lib/balance/status"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""

interface MeterPageProps {
	searchParams: Promise<Record<string, string | string[] | undefined>>
}

// The KR Meter's own log viewer, kept as one static page in public/meter-viewer. It reads the log in the
// browser and draws hero and skill icons from this site's game art. Fights come from the KR Meter app
// (uploaded with a key made here) or from a file the person opens.
export default async function MeterPage({ searchParams }: MeterPageProps) {
	const asked = readMeterParams(await searchParams)
	const user = await requireMember(meterPath(asked.filters, asked.page))
	const store = balanceStore().meter
	const { logs, total, page, pages } = store.page({ ...asked.filters, page: asked.page })
	const assets = `${basePath}/kingsraid-data/assets/`
	return (
		<Shell
			user={user}
			active="/balance/meter"
			title="Meter"
			description="Fights recorded with KR Meter: damage per hero and skill, buffs, modifiers and a timeline. Connect your meter to share the ones you pick, or open a log file."
		>
			<MeterBoard
				logs={logs}
				total={total}
				page={page}
				pages={pages}
				filters={asked.filters}
				choices={store.choices()}
				meter={
					canEdit(user)
						? {
								keys: store.keys(user.id),
								usage: store.usage(user.id),
								storageLimit: METER_LIMITS.storedBytes,
							}
						: null
				}
				userId={user.id}
				userName={user.name}
				isOwner={user.role === "owner"}
				siteUrl={balanceConfig()!.siteUrl}
				basePath={basePath}
				viewerSrc={`${basePath}/meter-viewer/index.html?assets=${encodeURIComponent(assets)}`}
				now={new Date().getTime()}
			/>
		</Shell>
	)
}
