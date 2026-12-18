import fs from "node:fs"
import path from "node:path"
import { getBossNamesForVersion, getHeroNamesForVersion } from "@/lib/get-data"
import type { KnownNames, TargetKind } from "@/lib/balance/parse"

/** Names from the game data, used to recognise headings in pasted posts. */
export async function knownNames(): Promise<KnownNames> {
	const [hero, boss] = await Promise.all([getHeroNamesForVersion("sprk"), getBossNamesForVersion("sprk")])
	return { hero, boss }
}

/** The portrait shown next to a hero or boss, or null when the site has none. */
export function portrait(kind: TargetKind, name: string): string | null {
	if (kind === "other") return null
	const file = kind === "hero" ? `heroes/${name}/ico.png` : `bosses/${name}.png`
	const assets = path.join(/* turbopackIgnore: true */ process.cwd(), "public", "kingsraid-data", "assets")
	const full = path.join(assets, file)
	return full.startsWith(assets) && fs.existsSync(full) ? `/kingsraid-data/assets/${file}` : null
}
