import { z } from "zod";

/** Public UUID syntax; accepting an ID never establishes access to its resource. */
export const publicId = z.uuid();
/** Public resource/organization slug syntax, independent of uniqueness checks. */
export const resourceSlug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/);
/** Scoped command key syntax; services own replay and conflict checks. */
export const operationKey = z.string().min(8).max(120);
/** Expected version for records whose initial, absent state has version zero. */
export const initialVersion = z.number().int().min(0);

/** Supported application locales for routing and persisted preferences. */
export const localeSchema = z.enum(["en", "es", "fr", "de"]);
export type Locale = z.infer<typeof localeSchema>;
export const locales = localeSchema.options;
export const defaultLocale: Locale = "en";

/** Accepts named IANA time zones supported by the current runtime, including UTC. */
export const timeZoneSchema = z
	.string()
	.max(100)
	.regex(/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z][A-Za-z0-9_+-]*)*$/)
	.refine((value) => {
		try {
			new Intl.DateTimeFormat("en", { timeZone: value });
			return true;
		} catch {
			return false;
		}
	});

/** Versioned personal display preferences. The verified session provides the account. */
export const languageRegionInput = z.strictObject({
	language: localeSchema,
	timeZone: timeZoneSchema,
	expectedVersion: initialVersion.max(2147483646),
});

export const localeNames = {
	en: "English",
	es: "Español",
	fr: "Français",
	de: "Deutsch",
} satisfies Record<Locale, string>;

/**
 * Checks whether an external value identifies a supported application locale.
 * @param value - A route, request or preference value to validate.
 * @returns Whether the value is a supported locale.
 */
export function isLocale(value: unknown): value is Locale {
	return locales.some((locale) => locale === value);
}

/**
 * Resolves an external locale, using English when the value is missing or unsupported.
 * @param value - A route, request or preference value to resolve.
 * @returns The supported locale to use.
 */
export function resolveLocale(value: unknown): Locale {
	return isLocale(value) ? value : defaultLocale;
}
