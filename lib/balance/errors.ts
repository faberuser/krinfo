/** A refusal whose message is meant for the person who made the request. */
export class BalanceError extends Error {
	override name = "BalanceError"
}

/**
 * Next bundles pages and API routes separately, so each has its own copy of this class while they
 * share one store. `instanceof` would miss refusals from a store that another bundle created.
 */
export const isBalanceError = (error: unknown): error is BalanceError =>
	error instanceof Error && error.name === "BalanceError"

export function checkText(value: unknown, label: string, max: number, required = true): string {
	const text = typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : ""
	if (required && !text) throw new BalanceError(`${label} can't be empty.`)
	if (text.length > max) throw new BalanceError(`${label} is too long (${text.length} of ${max} characters).`)
	return text
}
