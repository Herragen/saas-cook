import {
	defaultLocale,
	localeSchema,
} from "@saas-cook/api-contracts/inputs/common";
import { z } from "zod";

export const defaultAppName = "LayerZ";
export const productLogoPath = "/layerz-icon.svg";

// Explicit allowlist: never spread process.env into a page or client component.
const schema = z.object({
	appName: z.string().trim().min(1).max(80).default(defaultAppName),
	defaultLocale: localeSchema.default(defaultLocale),
});
export function publicConfig(env: Record<string, string | undefined>) {
	return schema.parse({
		appName: env.APP_NAME,
		defaultLocale: env.DEFAULT_LOCALE,
	});
}
