import type { Metadata } from "next"

export const metadata: Metadata = {
	title: "Balance board",
	description: "Team sign-in required.",
	robots: { index: false, follow: false },
}

export default function BalanceLayout({ children }: { children: React.ReactNode }) {
	return <>{children}</>
}
