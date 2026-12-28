import fs from "node:fs"
import path from "node:path"
import { balanceConfig } from "@/lib/balance/config"

/** Written by the game server's scripts/stats/export_usage.py. It names players, so it stays on this private page. */
export interface Usage {
	version: 2
	/** Unix time the game data was taken. */
	generatedAt: number
	windowDays: number
	/** Builds and scores of fewer players than this are left out. */
	minPlayers: number
	/** Heroes count as built from this level and transcendence. */
	minLevel: number
	minTranscend: number
	activePlayers: number
	contents: UsageContent[]
	heroes: UsageHero[]
	/** Nicknames, which a `UsagePlayer` points into. */
	players: string[]
}

/** One player's hero, as they had it built. What the game didn't keep, or they don't have, is left out. */
export interface UsagePlayer {
	/** Their place in `Usage.players`. */
	p: number
	score?: number
	/** Stars of the Unique Weapon, and of Unique Treasures 1 to 4. */
	uw?: number
	ut?: (number | null)[]
	/** Soul Weapon advancement and Ether level. */
	sw?: number
	ether?: number
	/** Brought to recorded PvE content. */
	used?: boolean
}

export interface UsageContent {
	key: string
	title: string
	/** What a player's best battle was ranked by. Clears and wins (PvP) have no score, only a rate. */
	measure: "damage" | "waves" | "level" | "clears" | "wins"
	players: number
	/** How many players the best quarter by score is. 0: too few to split. */
	topPlayers?: number
	medianScore?: number
	heroes: UsageRow[]
	teams: { heroes: string[]; players: number }[]
}

export interface UsageRow {
	hero: string
	players: number
	share: number
	topShare?: number
	medianScore?: number
	winRate?: number
	matches?: number
	build?: UsageBuild | null
	/** Best score first. */
	list: UsagePlayer[]
}

export interface UsageHero {
	hero: string
	owned: number
	/** Players who have them built, and how many of those used them in recorded PvE content. */
	built: number
	used: number
	/** How many of the built have the Soul Weapon at advancement 2. */
	sw2: number
	build: UsageBuild | null
	/** Everyone who has them built, the most invested first. */
	list: UsagePlayer[]
}

export interface UsageShare {
	name: string
	count: number
	share: number
}

export interface UsageBuild {
	players: number
	sets: UsageShare[]
	options: UsageShare[]
	optionsByPart: { part: string; players: number; options: UsageShare[] }[]
	treasures: UsageShare[]
	artifacts: UsageShare[]
	runes: UsageShare[]
	investment: UsageInvestment
}

/** How many of `players` reached each step. No `sw…`: the battle was saved without the Soul Weapon. */
export interface UsageInvestment {
	players: number
	t5: number
	uw: number
	uw5: number
	ut: number
	ut5: number
	sw?: number
	sw1?: number
	sw2?: number
	swMax?: number
	ether?: number | null
}

let cached: { file: string; changed: number; usage: Usage } | null = null

/** In the board's data folder, so it is never public. */
export const usageFile = () => path.join(path.dirname(balanceConfig()!.database), "usage.json")

/** The latest export, or null while there is none. */
export function readUsage(file = usageFile()): Usage | null {
	const changed = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs
	if (changed === undefined) return null
	if (cached?.file === file && cached.changed === changed) return cached.usage
	const usage = JSON.parse(fs.readFileSync(file, "utf-8")) as Usage
	if (usage.version !== 2) throw new Error(`usage.json has version ${usage.version}, this site reads version 2.`)
	cached = { file, changed, usage }
	return usage
}
