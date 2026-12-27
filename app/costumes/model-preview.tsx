"use client"

import { useEffect, useState } from "react"
import { Text } from "@/components/i18n/language-provider"
import { ModelViewer } from "@/components/models/ModelViewer"
import { Spinner } from "@/components/ui/spinner"
import { useModelAnimations } from "@/hooks/use-model-animations"
import type { ModelFile } from "@/model/Hero_Model"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""
// Models are large, so skip the ones passed over while quickly paging through costumes.
const LOAD_DELAY_MS = 300

interface ModelPreviewProps {
	heroId: string
	modelKey: string
}

export default function ModelPreview({ heroId, modelKey }: ModelPreviewProps) {
	const costumeKey = `${heroId}/${modelKey}`
	const [result, setResult] = useState<{ key: string; files: ModelFile[] | null } | null>(null)
	const [isLoading, setIsLoading] = useState(false)

	useEffect(() => {
		const controller = new AbortController()
		const timer = setTimeout(async () => {
			try {
				const query = new URLSearchParams({ hero: heroId, costume: modelKey })
				const response = await fetch(`${basePath}/api/hero-models?${query}`, { signal: controller.signal })
				if (!response.ok) throw new Error(`Failed to load model files: ${response.status}`)
				setResult({ key: costumeKey, files: await response.json() })
			} catch (error) {
				if (controller.signal.aborted) return
				console.error(error)
				setResult({ key: costumeKey, files: null })
			}
		}, LOAD_DELAY_MS)
		return () => {
			clearTimeout(timer)
			controller.abort()
		}
	}, [heroId, modelKey, costumeKey])

	const current = result?.key === costumeKey ? result : null
	const animations = useModelAnimations(costumeKey, current?.files ?? undefined)

	if (!current?.files) {
		return (
			<div className="flex h-full items-center justify-center text-muted-foreground">
				{current ? <Text messageKey="uiFailedToLoadThe3dModel" /> : <Spinner className="h-8 w-8" />}
			</div>
		)
	}

	return (
		<ModelViewer
			key={costumeKey}
			compact
			modelFiles={current.files}
			{...animations}
			isLoading={isLoading}
			setIsLoading={setIsLoading}
		/>
	)
}
