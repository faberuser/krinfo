import { useEffect } from "react"

/** Warm the full-size images the zoom modal shows for the current, previous and next items. */
export function usePreloadNearbyImages(items: readonly { path: string }[], currentIndex: number) {
	useEffect(() => {
		if (currentIndex < 0 || currentIndex >= items.length) return

		// Warm the original images used by the modal, rather than the optimized thumbnails.
		const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""
		const nearbyPaths = new Set(
			[0, -1, 1].map((offset) => items[(currentIndex + offset + items.length) % items.length].path),
		)

		for (const path of nearbyPaths) {
			const image = new window.Image()
			image.src = `${basePath}/kingsraid-data/assets/${path}`
			// Decode ahead of navigation too; a failed preload must not block browsing.
			void image.decode().catch(() => {})
		}
	}, [items, currentIndex])
}
