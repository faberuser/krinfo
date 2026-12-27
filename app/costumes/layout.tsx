import type { Metadata } from "next"

export const metadata: Metadata = {
	title: "Costumes",
	description: "Browse every hero's costumes by category.",
	openGraph: {
		title: "Costumes",
		description: "Browse every hero's costumes by category.",
	},
}

export default function CostumesLayout({ children }: { children: React.ReactNode }) {
	return <>{children}</>
}
