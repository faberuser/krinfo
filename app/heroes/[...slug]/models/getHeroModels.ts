import fs from "fs"
import path from "path"
import { cache } from "react"
import { ModelFile } from "@/model/Hero_Model"
import { expandDualWeapons, usesDefaultWeaponPosition, getWeaponFallbackFolders } from "@/components/models/heroWeaponConfig"
import { nameDiff, hairFallback, loadModelConfig } from "@/components/models/modelConfig"

// Define type mappings (most specific patterns first)
const TYPE_PATTERNS: Array<{ pattern: string; type: ModelFile["type"] }> = [
	// Determine component type - CHECK ORDER CAREFULLY
	{ pattern: "_HoodOpen_Hair", type: "hoodopen_hair" },
	{ pattern: "_HoodOpen", type: "hoodopen" },
	{ pattern: "_Hood_Hair", type: "hood_hair" },
	{ pattern: "_Hood", type: "hood" },
	{ pattern: "_Body", type: "body" },
	{ pattern: "_Mesh", type: "body" },
	{ pattern: "_Normal", type: "body" },
	{ pattern: "_Arms", type: "arms" },
	{ pattern: "_Arm", type: "arm" },
	{ pattern: "_Hair", type: "hair" },
	{ pattern: "_Weapon_Blue", type: "weapon_blue" },
	{ pattern: "_Weapon_Red", type: "weapon_red" },
	{ pattern: "_Weapon_Open", type: "weapon_open" },
	{ pattern: "_Weapon_Close", type: "weapon_close" },
	{ pattern: "_Weapon_A", type: "weapon_a" },
	{ pattern: "_Weapon_B", type: "weapon_b" },
	{ pattern: "_WeaponA", type: "weapona" },
	{ pattern: "_WeaponBottle", type: "weaponbottle" },
	{ pattern: "_WeaponB", type: "weaponb" },
	{ pattern: "_Weapon_L", type: "weapon_l" },
	{ pattern: "_Weapon_R", type: "weapon_r" },
	{ pattern: "_WeaponL", type: "weaponl" },
	{ pattern: "_WeaponR", type: "weaponr" },
	{ pattern: "_Weapon01", type: "weapon01" },
	{ pattern: "_Weapon02", type: "weapon02" },
	{ pattern: "_WeaponPen", type: "weaponpen" },
	{ pattern: "_WeaponScissors", type: "weaponscissors" },
	{ pattern: "_WeaponSkein", type: "weaponskein" },
	{ pattern: "_Weapon_Scissors", type: "weaponscissors" },
	{ pattern: "_Weapon_Skein", type: "weaponskein" },
	{ pattern: "_Handle", type: "handle" },
	{ pattern: "_Weapon", type: "weapon" },
	{ pattern: "_Shield", type: "shield" },
	{ pattern: "_Sword", type: "sword" },
	{ pattern: "_Lance", type: "lance" },
	{ pattern: "_Gunblade", type: "gunblade" },
	{ pattern: "_Axe", type: "axe" },
	{ pattern: "_Arrow", type: "arrow" },
	{ pattern: "_Quiver", type: "quiver" },
	{ pattern: "_Sheath", type: "sheath" },
	{ pattern: "_Bag", type: "bag" },
	{ pattern: "_Mask", type: "mask" },
]

function getModelType(folderName: string): ModelFile["type"] | null {
	for (const { pattern, type } of TYPE_PATTERNS) {
		if (folderName.includes(pattern)) {
			return type
		}
	}
	return null
}

const HEROES_DIR = path.join(process.cwd(), "public", "kingsraid-models", "models", "heroes")

function loadServerModelConfig() {
	return loadModelConfig(async (file) => JSON.parse(await fs.promises.readFile(
		path.join(process.cwd(), "public", "kingsraid-models", file), "utf8",
	)))
}

function belongsToHero(folderName: string, mappedHeroName: string): boolean {
	const prefix = `hero_${mappedHeroName.toLowerCase()}_`
	return ["vari", "cos", "substory"].some((kind) => folderName.toLowerCase().startsWith(prefix + kind))
}

/** Facial meshes and "Extra" copies aren't standalone costumes. */
function isSkippedFolder(folderName: string): boolean {
	return /_facial|extra/i.test(folderName)
}

/**
 * Extract the costume name from a model folder name:
 * Hero_Lewsia_Vari03_Cos17Summer_Body -> Vari03_Cos17Summer
 * Hero_Roi_Substory01_01_Body -> Substory01_01
 * Hero_Lewsia_Vari03_Body -> Vari03, Hero_Isaiah_Cos21Advance_Weapon_A -> Cos21Advance
 */
function getCostumeKey(folderName: string): string | null {
	const match =
		folderName.match(/Hero_\w+_(Vari\w+)_(Cos\w+)_/) ??
		folderName.match(/Hero_\w+_(Substory\w+)_/) ??
		folderName.match(/Hero_\w+_((?:Cos|Vari)\w+?)_/)
	return match ? match.slice(1).join("_") : null
}

/** Heroes that have a model folder. */
export const getModelHeroNames = cache(async (): Promise<string[]> => {
	if (process.env.NEXT_PUBLIC_ENABLE_MODELS_VOICES !== "true") return []
	try {
		const entries = await fs.promises.readdir(HEROES_DIR, { withFileTypes: true })
		return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error(error)
		return []
	}
})

/** Costume names a hero has models for, read from folder names only so listing every hero stays cheap. */
export async function getHeroModelKeys(heroName: string): Promise<string[]> {
	if (!(await getModelHeroNames()).includes(heroName)) return []
	await loadServerModelConfig()
	const folders = await fs.promises.readdir(path.join(HEROES_DIR, heroName))
	const keys = folders
		.filter((name) => belongsToHero(name, nameDiff[heroName] || heroName) && !isSkippedFolder(name))
		.filter((name) => getModelType(name) === "body")
		.map(getCostumeKey)
	return [...new Set(keys.filter((key) => key !== null))]
}

export const getHeroModels = cache(async (heroName: string): Promise<{ [costume: string]: ModelFile[] }> => {
	if (process.env.NEXT_PUBLIC_ENABLE_MODELS_VOICES !== "true") return {}
	await loadServerModelConfig()
	const modelsDir = HEROES_DIR
	const heroModels: { [costume: string]: ModelFile[] } = {}

	// Use mapped name if available
	const mappedHeroName = nameDiff[heroName] || heroName
	const heroDir = path.join(modelsDir, heroName)
	const facialMetadataPath = fs.existsSync(path.join(modelsDir, "..", "hero-facial", `${heroName}.json`))
		? `/kingsraid-models/models/hero-facial/${encodeURIComponent(heroName)}.json`
		: undefined

	try {
		if (!fs.existsSync(heroDir)) return heroModels
		const modelFolders = await fs.promises.readdir(heroDir, { withFileTypes: true })

		// Filter folders that belong to this hero
		const heroFolders = modelFolders.filter((folder) => belongsToHero(folder.name, mappedHeroName))

		// Group by costume name
		const costumeGroups: { [costume: string]: string[] } = {}

		heroFolders.forEach((folder) => {
			const costumeName = getCostumeKey(folder.name)
			if (costumeName) (costumeGroups[costumeName] ??= []).push(folder.name)
		})

		// Process each costume group
		for (const [costumeName, folders] of Object.entries(costumeGroups)) {
			const models: ModelFile[] = []

			for (const folderName of folders) {
				// Skip facial mesh folders
				if (isSkippedFolder(folderName)) {
					continue
				}

				const folderPath = path.join(heroDir, folderName)

				try {
					const files = await fs.promises.readdir(folderPath)
					const fbxFile = files.find((file) => file.endsWith(".fbx"))

					if (fbxFile) {
						const type = getModelType(folderName)
						if (!type) {
							continue // Skip unknown types
						}

						// Check if hero in weapon_defaultpos.json for default position
						const defaultPos = usesDefaultWeaponPosition(mappedHeroName)

						models.push({
							name: `${costumeName}_${type}`,
							path: `${heroName}/${folderName}/${fbxFile}`,
							type: type,
							...(type === "body" ? { facialMetadataPath } : {}),
							defaultPosition: defaultPos,
						})
					}
				} catch (error) {
					console.warn(error)
				}
			}

			// Only add costume if it has at least a body model
			if (models.some((m) => m.type === "body")) {
				heroModels[costumeName] = models
			}
		}

		// Only fallback for hair and one weapon type if missing
		for (const [costumeName, models] of Object.entries(heroModels)) {
			// Hair fallback (unchanged)
			if (!models.some((m) => m.type === "hair")) {
				let found: ModelFile | undefined

				// Check hair_fallback.json for this costume
				if (hairFallback[`Hero_${mappedHeroName}_${costumeName}`]) {
					const fallbackFolder = hairFallback[`Hero_${mappedHeroName}_${costumeName}`]
					const fallbackPath = path.join(heroDir, fallbackFolder)
					try {
						const files = await fs.promises.readdir(fallbackPath)
						const fbxFile = files.find((file) => file.endsWith(".fbx"))
						if (fbxFile) {
							found = {
								name: `${costumeName}_hair`,
								path: `${heroName}/${fallbackFolder}/${fbxFile}`,
								type: "hair",
							}
						}
					} catch (e) {
						console.warn(e)
					}
				}

				// If not found, fallback to any other costume's hair
				// if (!found) {
				// 	for (const [otherCostume, otherModels] of Object.entries(heroModels)) {
				// 		if (otherCostume === costumeName) continue
				// 		found = otherModels.find((m) => m.type === "hair")
				// 		if (found) break
				// 	}
				// }

				if (found) {
					models.push({
						...found,
						name: `${costumeName}_hair`,
					})
				}
			}

			for (const fallbackFolder of getWeaponFallbackFolders(mappedHeroName, costumeName, models)) {
				const fallbackPath = path.join(heroDir, fallbackFolder)
				try {
					const files = await fs.promises.readdir(fallbackPath)
					const fbxFile = files.find((file) => file.endsWith(".fbx"))
					if (fbxFile) {
						const type = getModelType(fallbackFolder) ?? "weapon"
						models.push({
							name: `${costumeName}_${type}`,
							path: `${heroName}/${fallbackFolder}/${fbxFile}`,
							type,
						})
					}
				} catch (e) {
					console.warn(e)
				}
			}
		}

		for (const [costumeName, models] of Object.entries(heroModels)) {
			heroModels[costumeName] = expandDualWeapons(heroName, models)
		}
		return heroModels
	} catch (error) {
		console.error(error)
		return {}
	}
})
