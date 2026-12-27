"use client"

import { Text } from "@/components/i18n/language-provider"
import { useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { ModelViewer } from "@/components/models/ModelViewer"
import { ModelsProps } from "@/components/models/types"
import { ModelSelector } from "@/components/models/ModelSelector"
import { formatCostumeName } from "@/components/models/utils"
import { useModelAnimations } from "@/hooks/use-model-animations"

export default function Models({ heroModels, availableScenes = [], voiceFiles }: ModelsProps) {
	const [selectedCostume, setSelectedCostume] = useState<string>("")
	const [isLoadingModels, setIsLoadingModels] = useState(false)
	const { availableAnimations, selectedAnimation, setSelectedAnimation } = useModelAnimations(
		selectedCostume,
		heroModels[selectedCostume],
	)

	const costumeOptions = Object.keys(heroModels).sort()
	const currentModels = selectedCostume ? heroModels[selectedCostume] || [] : []

	if (costumeOptions.length === 0) {
		return (
			<Card>
				<CardContent>
					<div className="text-center text-muted-foreground py-8">
						<Text messageKey="uiNo3dModelsAvailableForThisHero" />
					</div>
				</CardContent>
			</Card>
		)
	}

	return (
		<div className="space-y-6">
			{/* Main content */}
			{!selectedCostume ? (
				<div className="justify-center items-center flex text-muted-foreground h-10 max-h-10 lg:h-200 lg:max-h-200 border rounded-lg">
					<Text messageKey="uiSelectACostumeFromTheListToView3dModel" />
				</div>
			) : currentModels.length > 0 ? (
				<ModelViewer
					key="model-viewer-stable"
					modelFiles={currentModels}
					availableAnimations={availableAnimations}
					selectedAnimation={selectedAnimation}
					setSelectedAnimation={setSelectedAnimation}
					isLoading={isLoadingModels}
					setIsLoading={setIsLoadingModels}
					availableScenes={availableScenes}
					voiceFiles={voiceFiles}
				/>
			) : (
				<div className="justify-center items-center flex text-muted-foreground lg:h-200 lg:max-h-200 border rounded-lg">
					<Text messageKey="uiNoModelsAvailableForThisCostume" />
				</div>
			)}

			{/* Costume selection panel below */}
			<ModelSelector
				modelOptions={costumeOptions}
				selectedModel={selectedCostume}
				setSelectedModel={setSelectedCostume}
				models={heroModels}
				isLoadingModels={isLoadingModels}
				isOpen={true}
				formatName={formatCostumeName}
			/>
		</div>
	)
}
