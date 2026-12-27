import fs from "node:fs"
import path from "node:path"
import { getArtifactNamesForVersion, getBossNamesForVersion, getData, getHeroNamesForVersion } from "@/lib/get-data"
import { isListed, portraitFile, type KnownNames, type TargetKind } from "@/lib/balance/parse"

/** Names from the game data, used to recognise headings in pasted posts. */
export async function knownNames(): Promise<KnownNames> {
	const [hero, boss, artifact] = await Promise.all([
		getHeroNamesForVersion("sprk"),
		getBossNamesForVersion("sprk"),
		getArtifactNamesForVersion("sprk"),
	])
	return { hero, boss, artifact }
}

let classes: Promise<Record<string, string>> | null = null

/** The class of each hero, such as Kasel: Warrior. */
export function heroClasses(): Promise<Record<string, string>> {
	classes ??= getData("heroes", { dataVersion: "sprk" }).then((heroes) =>
		Object.fromEntries(
			(heroes as { profile: { name: string; class: string } }[]).map(({ profile }) => [
				profile.name,
				profile.class,
			]),
		),
	)
	return classes
}

/** The portrait shown next to a hero, boss or artifact, or null when the site has none. */
export function portrait(kind: TargetKind, name: string): string | null {
	if (!isListed(kind)) return null
	const file = portraitFile(kind, name)
	const assets = path.join(/* turbopackIgnore: true */ process.cwd(), "public", "kingsraid-data", "assets")
	const full = path.join(assets, file)
	return full.startsWith(assets) && fs.existsSync(full) ? `/kingsraid-data/assets/${file}` : null
}
