"use client"

import { useState } from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function CopyButton({ text, children }: { text: string; children: React.ReactNode }) {
	const [state, setState] = useState<"idle" | "copied" | "failed">("idle")
	async function copy() {
		try {
			await navigator.clipboard.writeText(text)
			setState("copied")
		} catch {
			setState("failed")
		}
		setTimeout(() => setState("idle"), 2000)
	}
	return (
		<Button type="button" variant="outline" size="sm" onClick={copy}>
			{state === "copied" ? <Check /> : <Copy />}
			{state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : children}
		</Button>
	)
}
