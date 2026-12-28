import { afterEach, expect, test } from "bun:test"
import { TEST_USER, balanceConfig, balanceNoLogin } from "@/lib/balance/config"

const saved = { ...process.env }
afterEach(() => {
	for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]
	Object.assign(process.env, saved)
})

function given(mode: string, noLogin?: string) {
	for (const key of Object.keys(process.env)) if (key.startsWith("BALANCE_")) delete process.env[key]
	Object.assign(process.env, { NODE_ENV: mode }, noLogin && { BALANCE_NO_LOGIN: noLogin })
}

test("the development server can open the board without signing in", () => {
	given("development", "true")
	expect(balanceNoLogin()).toBe(true)
	expect(balanceConfig()?.owners.has(TEST_USER.id)).toBe(true)
})

test("a built site ignores the setting", () => {
	given("production", "true")
	expect(balanceNoLogin()).toBe(false)
	expect(balanceConfig()).toBeNull()
	Object.assign(process.env, {
		BALANCE_SITE_URL: "https://krinfo.net",
		BALANCE_DISCORD_CLIENT_ID: "1",
		BALANCE_DISCORD_CLIENT_SECRET: "2",
		BALANCE_OWNER_IDS: "3",
	})
	expect(balanceConfig()?.owners.has(TEST_USER.id)).toBe(false)
})

test("without the setting, nobody gets in unasked", () => {
	given("development")
	expect(balanceNoLogin()).toBe(false)
	expect(balanceConfig()).toBeNull()
})

test("keys that are missing or too short turn their connection off", () => {
	given("development", "true")
	expect(balanceConfig()).toMatchObject({ botKey: null, usageKey: null })
	Object.assign(process.env, { BALANCE_BOT_KEY: "b".repeat(31), BALANCE_USAGE_KEY: ` ${"u".repeat(32)}\n` })
	expect(balanceConfig()).toMatchObject({ botKey: null, usageKey: "u".repeat(32) })
})
