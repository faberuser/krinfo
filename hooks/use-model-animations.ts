import { useCallback, useEffect, useRef, useState } from "react"
import { FBXLoader } from "three-stdlib"
import { AnimationClip, Group } from "three"
import { formatAnimationName } from "@/components/models/utils"
import type { ModelFile } from "@/model/Hero_Model"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""
const NO_ANIMATIONS: string[] = []

function defaultAnimation(names: string[]): string | null {
	return names.find((name) => name.includes("InnIdle")) ?? names[0] ?? null
}

async function loadAnimationNames(modelFiles: ModelFile[]): Promise<string[]> {
	// Try to find body model first, as it typically has the most complete animation set
	const source = modelFiles.find((m) => m.type === "body") ?? modelFiles[0]
	const fbx = await new Promise<Group>((resolve, reject) => {
		const timeout = setTimeout(() => reject(new Error(`Timeout loading ${source.path}`)), 60000)
		new FBXLoader().load(
			`${basePath}/kingsraid-models/models/heroes/${source.path}`,
			(loadedFbx) => {
				clearTimeout(timeout)
				resolve(loadedFbx)
			},
			undefined,
			(error) => {
				clearTimeout(timeout)
				reject(error)
			},
		)
	})

	// Hide weapon animations from UI
	const names = (fbx.animations ?? [])
		.map((clip: AnimationClip) => clip.name)
		.filter((name) => !["Extra", "_Weapon@", "_Weapon_Facial@"].some((part) => name.includes(part)))
		.sort((a, b) => formatAnimationName(a).localeCompare(formatAnimationName(b)))

	// Move animation containing "InnIdle" to the top if it exists
	const innIdleIndex = names.findIndex((name) => name.includes("InnIdle"))
	if (innIdleIndex > 0) names.unshift(...names.splice(innIdleIndex, 1))
	return names
}

/** Animation names for a hero costume; `cacheKey` must identify the costume's model files. */
export function useModelAnimations(cacheKey: string, modelFiles: ModelFile[] | undefined) {
	const cacheRef = useRef<Map<string, string[]>>(new Map())
	const [loaded, setLoaded] = useState<{ key: string; names: string[] } | null>(null)
	const [selected, setSelected] = useState<{ key: string; name: string | null } | null>(null)

	useEffect(() => {
		if (!cacheKey || !modelFiles?.length) return
		let active = true
		const cached = cacheRef.current.get(cacheKey)
		const names = cached
			? Promise.resolve(cached)
			: loadAnimationNames(modelFiles).catch((error) => {
					console.error(`Failed to load animations for costume ${cacheKey}:`, error)
					return NO_ANIMATIONS
				})
		void names.then((result) => {
			// Also cache failures, to avoid repeated failed loads
			cacheRef.current.set(cacheKey, result)
			if (!active) return
			setLoaded({ key: cacheKey, names: result })
			setSelected({ key: cacheKey, name: defaultAnimation(result) })
		})
		return () => {
			active = false
		}
	}, [cacheKey, modelFiles])

	const setSelectedAnimation = useCallback(
		(name: string | null) => setSelected({ key: cacheKey, name }),
		[cacheKey],
	)

	return {
		availableAnimations: loaded?.key === cacheKey ? loaded.names : NO_ANIMATIONS,
		selectedAnimation: selected?.key === cacheKey ? selected.name : null,
		setSelectedAnimation,
	}
}
