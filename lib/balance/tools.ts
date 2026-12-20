import type { BalanceUser } from "@/lib/balance/types"

export const TOOL_LIMITS = {
	title: 120,
	body: 20_000,
	files: 20,
	/** Cloudflare's free plan refuses uploads over 100 MB before they reach the site. */
	fileBytes: 95 * 1024 * 1024,
}

export interface ToolFile {
	id: string
	name: string
	size: number
	uploaderName: string
	createdAt: number
}

/** A post in the Tools tab. */
export interface Tool {
	id: number
	title: string
	body: string
	/** Goes up with every change, so nobody overwrites an edit they haven't seen. */
	version: number
	authorId: string
	authorName: string
	createdAt: number
	editedAt: number | null
	editorName: string | null
	files: ToolFile[]
}

/** What the form sends. Without an ID it makes a new post. */
export interface ToolInput {
	id: number | null
	version: number
	title: string
	body: string
	/** IDs of uploaded files, in order. */
	files: string[]
}

export const fileUrl = (id: string) => `/api/balance/files/${id}`

export function fileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Others run these files, so not every editor can swap them: only the author, approvers and owners. */
export const canChangeTool = (user: BalanceUser, tool: Tool) =>
	user.role === "owner" || user.role === "approver" || (user.role === "member" && tool.authorId === user.id)

/** Posts that contain every searched word, in their texts or file names. */
export function searchTools(tools: Tool[], q: string): Tool[] {
	const words = q.toLowerCase().split(/\s+/).filter(Boolean)
	return tools.filter((tool) => {
		const text = [tool.title, tool.body, ...tool.files.map(({ name }) => name)].join("\n").toLowerCase()
		return words.every((word) => text.includes(word))
	})
}
