import type { Locale } from "@saas-cook/api-contracts/inputs/common";
import de from "./messages/de/backoffice.json";
import en from "./messages/en/backoffice.json";
import es from "./messages/es/backoffice.json";
import fr from "./messages/fr/backoffice.json";

export const catalogs = { en, es, fr, de } satisfies Record<Locale, typeof en>;
