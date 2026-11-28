import { resolveLocale } from "@saas-cook/api-contracts/inputs/common";
import { getRequestConfig } from "next-intl/server";
import en from "./messages/en/backoffice.json";
import es from "./messages/es/backoffice.json";
import fr from "./messages/fr/backoffice.json";

const catalogs = { en, es, fr };
export default getRequestConfig(async ({ requestLocale }) => {
	const locale = resolveLocale(await requestLocale);
	return {
		locale,
		messages: catalogs[locale],
	};
});
