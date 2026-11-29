import { resolveLocale } from "@saas-cook/api-contracts/inputs/common";
import { getRequestConfig } from "next-intl/server";
import { catalogs } from "./catalogs";

export default getRequestConfig(async ({ requestLocale }) => {
	const locale = resolveLocale(await requestLocale);
	return {
		locale,
		messages: catalogs[locale],
	};
});
