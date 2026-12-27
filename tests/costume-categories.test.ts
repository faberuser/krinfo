import { describe, expect, test } from "bun:test"
import { COSTUME_CATEGORIES, getCostumeCategories } from "@/lib/costume-categories"
import messageKeys from "@/lib/i18n/message-keys.json"

const ids = (name: string) => getCostumeCategories(name).map(({ id }) => id)

describe("costume categories", () => {
	test("groups variants under their theme", () => {
		for (const name of ["Swimsuit", "Second Swimsuit", "Corrupted Swimsuit", "Swimsuit (5 star)"]) {
			expect(ids(name)).toEqual(["swimsuit"])
		}
		expect(ids("Christmas Edited %")).toEqual(["christmas"])
		expect(ids("Limited (Hair)")).toEqual(["limited"])
	})

	test("lists two-theme costumes in both categories", () => {
		expect(ids("Halloween Swimsuit")).toEqual(["swimsuit", "halloween"])
		expect(ids("Wedding Swimsuit")).toEqual(["swimsuit", "wedding"])
	})

	test("handles filename typos, casing and underscores", () => {
		expect(ids("Scool")).toEqual(["school"])
		expect(ids("Word")).toEqual(["world"])
		expect(ids("Curropted Swimsuit")).toEqual(["swimsuit"])
		expect(ids("Sci-fi")).toEqual(ids("Sci-Fi"))
		expect(ids("second_swimsuit")).toEqual(["swimsuit"])
	})

	test("falls back to Other", () => {
		expect(ids("Glory")).toEqual(["other"])
		expect(ids("cos_01")).toEqual(["other"])
	})

	test("has unique ids and translatable labels", () => {
		expect(new Set(COSTUME_CATEGORIES.map(({ id }) => id)).size).toBe(COSTUME_CATEGORIES.length)
		for (const { label } of COSTUME_CATEGORIES) expect(messageKeys).toHaveProperty([label])
	})
})
