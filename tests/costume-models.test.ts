import { describe, expect, test } from "bun:test"
import { matchCostumeModels } from "@/lib/costume-models"

describe("costume model matching", () => {
	test("maps readable names to the game's internal names", () => {
		expect(
			matchCostumeModels(
				"Kasel",
				["Ashen", "Basic", "Halloween", "League of Honor", "School", "Sincere Kindness", "World"],
				["Cos16SL", "Cos19Halloween", "Cos19NewYear", "Cos21Advance", "Cos21Thanks", "Cos22GloryLeague", "Vari01", "Vari05"],
			),
		).toEqual({
			Ashen: "Cos21Advance",
			Basic: "Vari05",
			Halloween: "Cos19Halloween",
			"League of Honor": "Cos22GloryLeague",
			School: "Cos16SL",
			"Sincere Kindness": "Cos21Thanks",
			World: "Cos19NewYear",
		})
	})

	test("orders repeated themes by release", () => {
		expect(
			matchCostumeModels(
				"Laias",
				["Second Swimsuit", "Swimsuit", "Third Swimsuit"],
				["Cos21Summer", "Cos17Summer02", "Cos17Summer"],
			),
		).toEqual({ Swimsuit: "Cos17Summer", "Second Swimsuit": "Cos17Summer02", "Third Swimsuit": "Cos21Summer" })
		expect(matchCostumeModels("Chase", ["Wedding Swimsuit", "Wedding"], ["Cos21Wedding", "Cos18Wedding"])).toEqual({
			Wedding: "Cos18Wedding",
			"Wedding Swimsuit": "Cos21Wedding",
		})
	})

	test("applies overrides where release order is misleading", () => {
		expect(matchCostumeModels("Frey", ["Second World", "World"], ["Cos18NewYear", "Cos19NewYear"])).toEqual({
			World: "Cos19NewYear",
			"Second World": "Cos18NewYear",
		})
	})

	test("pairs a single leftover but never guesses between several", () => {
		expect(matchCostumeModels("Aisha", ["Fallen"], ["Cos19UserPick"])).toEqual({ Fallen: "Cos19UserPick" })
		expect(matchCostumeModels("X", ["Mystery", "Other"], ["Cos19Foo", "Cos20Bar"])).toEqual({})
		expect(matchCostumeModels("X", ["Halloween"], [])).toEqual({})
	})
})
