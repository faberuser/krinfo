import { Suspense } from "react"
import type { HeroData } from "@/model/Hero"
import { getCostumeData } from "@/app/heroes/[...slug]/models/getCostumes"
import { getHeroModelKeys } from "@/app/heroes/[...slug]/models/getHeroModels"
import CostumesClient, { type CostumeHero } from "@/app/costumes/client"
import { GameLanguageScope } from "@/components/i18n/language-provider"
import { Spinner } from "@/components/ui/spinner"
import { DATA_VERSIONS } from "@/lib/constants"
import { matchCostumeModels } from "@/lib/costume-models"
import { getData, getHeroReleaseOrder } from "@/lib/get-data"

export default async function CostumesPage() {
	const [heroesByVersion, releaseOrder] = await Promise.all([
		Promise.all(DATA_VERSIONS.map((version) => getData("heroes", { dataVersion: version }) as Promise<HeroData[]>)),
		getHeroReleaseOrder("legacy"),
	])

	// Artwork is shared between data versions, and newer versions have fewer heroes.
	// Combine them all so the gallery is complete; Legacy, the last version, wins.
	const heroesById = new Map<string, HeroData>()
	for (const hero of heroesByVersion.flat()) {
		if (hero.costumes) heroesById.set(hero.id, hero)
	}

	const heroes: CostumeHero[] = await Promise.all(
		[...heroesById.values()].map(async ({ id, profile: { name, title }, aliases, costumes: costumePath }) => {
			const [costumes, modelKeys] = await Promise.all([getCostumeData(costumePath), getHeroModelKeys(id)])
			const models = matchCostumeModels(
				id,
				costumes.map((costume) => costume.name),
				modelKeys,
			)
			return { id, profile: { name, title }, aliases, costumes, models }
		}),
	)

	return (
		<GameLanguageScope version="legacy">
			<Suspense
				fallback={
					<div className="flex items-center justify-center h-96">
						<Spinner className="h-8 w-8" />
					</div>
				}
			>
				<CostumesClient heroes={heroes} releaseOrder={releaseOrder} />
			</Suspense>
		</GameLanguageScope>
	)
}
