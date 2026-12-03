import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { featureMessages, localeMessages } from "./catalogs";
import { defaultLocale, isLocale, locales, resolveLocale } from "./locales";

function entries(
	value: Record<string, unknown>,
	prefix = "",
): [string, string][] {
	return Object.entries(value).flatMap(([key, child]): [string, string][] => {
		const path = prefix ? `${prefix}.${key}` : key;
		if (typeof child === "string") return [[path, child]];
		return entries(child as Record<string, unknown>, path);
	});
}

function placeholders(message: string) {
	return [
		...new Set(Array.from(message.matchAll(/\{(\w+)(?:[,}])/g), (m) => m[1])),
	].sort();
}

describe("Application translation catalogs", () => {
	const reference = new Map(entries(localeMessages(defaultLocale)));
	for (const locale of locales) {
		it(`${locale} has matching keys/placeholders and formats every message`, () => {
			const messages = localeMessages(locale);
			const catalog = entries(messages);
			expect(catalog.map(([key]) => key).sort()).toEqual(
				[...reference.keys()].sort(),
			);
			const t = createTranslator({
				locale,
				messages,
				onError(error) {
					throw error;
				},
			});
			for (const [key, message] of catalog) {
				expect(placeholders(message), `${locale}:${key}`).toEqual(
					placeholders(reference.get(key) ?? ""),
				);
				const values = Object.fromEntries(
					placeholders(message).map((name) => [
						name,
						name === "count" || name === "row" ? 2 : "example",
					]),
				);
				expect(
					t(key as Parameters<typeof t>[0], values),
					`${locale}:${key}`,
				).not.toBe("");
			}
		});
	}
	it("formats singular/plural counts and interpolated row errors", () => {
		const en = createTranslator({
			locale: "en",
			messages: featureMessages("en"),
		});
		const es = createTranslator({
			locale: "es",
			messages: featureMessages("es"),
		});
		const fr = createTranslator({
			locale: "fr",
			messages: featureMessages("fr"),
		});
		const de = createTranslator({
			locale: "de",
			messages: featureMessages("de"),
		});
		expect(en("Customers.loaded", { count: 1 })).toBe(
			"Customers loaded. 1 customer on this page.",
		);
		expect(en("Customers.loaded", { count: 2 })).toBe(
			"Customers loaded. 2 customers on this page.",
		);
		expect(es("Customers.loaded", { count: 1 })).toBe(
			"Clientes cargados. 1 cliente en esta página.",
		);
		expect(es("Customers.loaded", { count: 2 })).toBe(
			"Clientes cargados. 2 clientes en esta página.",
		);
		expect(en("DataJobs.rowsChecked", { count: 1 })).toBe("1 row checked");
		expect(en("DataJobs.rowsChecked", { count: 2 })).toBe("2 rows checked");
		expect(es("DataJobs.rowsChecked", { count: 1 })).toBe("1 fila revisada");
		expect(es("DataJobs.rowsChecked", { count: 2 })).toBe("2 filas revisadas");
		expect(es("OrganizationSettings.attempts", { count: 1 })).toBe("1 intento");
		expect(es("DataJobs.row", { row: 4, errors: "duplicado" })).toBe(
			"Fila 4: duplicado",
		);
		expect(fr("DataJobs.rowsChecked", { count: 1 })).toBe("1 ligne vérifiée");
		expect(fr("DataJobs.rowsChecked", { count: 2 })).toBe("2 lignes vérifiées");
		expect(de("DataJobs.rowsChecked", { count: 1 })).toBe("1 Zeile geprüft");
		expect(de("DataJobs.rowsChecked", { count: 2 })).toBe("2 Zeilen geprüft");
		expect(de("DataJobs.row", { row: 4, errors: "Duplikat" })).toBe(
			"Zeile 4: Duplikat",
		);
	});
	it("accepts registered locales and resolves unsupported/missing values centrally", () => {
		for (const locale of locales) {
			expect(isLocale(locale)).toBe(true);
			expect(resolveLocale(locale)).toBe(locale);
		}
		expect(isLocale("xx")).toBe(false);
		expect(resolveLocale("xx")).toBe(defaultLocale);
		expect(resolveLocale(undefined)).toBe(defaultLocale);
	});
});
