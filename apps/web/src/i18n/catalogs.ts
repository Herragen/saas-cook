import { messages } from "@saas-cook/ui/messages";
import { accountMessages } from "./account";
import type { Locale } from "./locales";
import deApiKeys from "./messages/de/api-keys.json";
import deDataJobs from "./messages/de/data-jobs.json";
import deDiscovery from "./messages/de/discovery.json";
import deFeatureUi from "./messages/de/feature-ui.json";
import deLanguageRegion from "./messages/de/language-region.json";
import deNavigation from "./messages/de/navigation.json";
import deNotifications from "./messages/de/notifications.json";
import deOrganizationSettings from "./messages/de/organization-settings.json";
import deOrganizations from "./messages/de/organizations.json";
import dePrivacy from "./messages/de/privacy.json";
import deProjectWebsites from "./messages/de/project-websites.json";
import dePublicPages from "./messages/de/public-pages.json";
import enApiKeys from "./messages/en/api-keys.json";
import enDataJobs from "./messages/en/data-jobs.json";
import enDiscovery from "./messages/en/discovery.json";
import enFeatureUi from "./messages/en/feature-ui.json";
import enLanguageRegion from "./messages/en/language-region.json";
import enNavigation from "./messages/en/navigation.json";
import enNotifications from "./messages/en/notifications.json";
import enOrganizationSettings from "./messages/en/organization-settings.json";
import enOrganizations from "./messages/en/organizations.json";
import enPrivacy from "./messages/en/privacy.json";
import enProjectWebsites from "./messages/en/project-websites.json";
import enPublicPages from "./messages/en/public-pages.json";
import esApiKeys from "./messages/es/api-keys.json";
import esDataJobs from "./messages/es/data-jobs.json";
import esDiscovery from "./messages/es/discovery.json";
import esFeatureUi from "./messages/es/feature-ui.json";
import esLanguageRegion from "./messages/es/language-region.json";
import esNavigation from "./messages/es/navigation.json";
import esNotifications from "./messages/es/notifications.json";
import esOrganizationSettings from "./messages/es/organization-settings.json";
import esOrganizations from "./messages/es/organizations.json";
import esPrivacy from "./messages/es/privacy.json";
import esProjectWebsites from "./messages/es/project-websites.json";
import esPublicPages from "./messages/es/public-pages.json";
import frApiKeys from "./messages/fr/api-keys.json";
import frDataJobs from "./messages/fr/data-jobs.json";
import frDiscovery from "./messages/fr/discovery.json";
import frFeatureUi from "./messages/fr/feature-ui.json";
import frLanguageRegion from "./messages/fr/language-region.json";
import frNavigation from "./messages/fr/navigation.json";
import frNotifications from "./messages/fr/notifications.json";
import frOrganizationSettings from "./messages/fr/organization-settings.json";
import frOrganizations from "./messages/fr/organizations.json";
import frPrivacy from "./messages/fr/privacy.json";
import frProjectWebsites from "./messages/fr/project-websites.json";
import frPublicPages from "./messages/fr/public-pages.json";

const catalogs = {
	en: {
		DataJobs: enDataJobs,
		Privacy: enPrivacy,
		OrganizationSettings: enOrganizationSettings,
		Organizations: enOrganizations,
		Notifications: enNotifications,
		PublicPages: enPublicPages,
		FeatureUi: enFeatureUi,
		LanguageRegion: enLanguageRegion,
		Discovery: enDiscovery,
		ApiKeys: enApiKeys,
		ProjectWebsites: enProjectWebsites,
		Navigation: enNavigation,
	},
	es: {
		DataJobs: esDataJobs,
		Privacy: esPrivacy,
		OrganizationSettings: esOrganizationSettings,
		Organizations: esOrganizations,
		Notifications: esNotifications,
		PublicPages: esPublicPages,
		FeatureUi: esFeatureUi,
		LanguageRegion: esLanguageRegion,
		Discovery: esDiscovery,
		ApiKeys: esApiKeys,
		ProjectWebsites: esProjectWebsites,
		Navigation: esNavigation,
	},
	fr: {
		DataJobs: frDataJobs,
		Privacy: frPrivacy,
		OrganizationSettings: frOrganizationSettings,
		Organizations: frOrganizations,
		Notifications: frNotifications,
		PublicPages: frPublicPages,
		FeatureUi: frFeatureUi,
		LanguageRegion: frLanguageRegion,
		Discovery: frDiscovery,
		ApiKeys: frApiKeys,
		ProjectWebsites: frProjectWebsites,
		Navigation: frNavigation,
	},
	de: {
		DataJobs: deDataJobs,
		Privacy: dePrivacy,
		OrganizationSettings: deOrganizationSettings,
		Organizations: deOrganizations,
		Notifications: deNotifications,
		PublicPages: dePublicPages,
		FeatureUi: deFeatureUi,
		LanguageRegion: deLanguageRegion,
		Discovery: deDiscovery,
		ApiKeys: deApiKeys,
		ProjectWebsites: deProjectWebsites,
		Navigation: deNavigation,
	},
};
/**
 * Selects all domain-owned translation catalogs for a supported locale.
 * @param locale - A locale from the central supported-locale definition.
 * @returns Feature namespaces used by rendering and catalog completeness tests.
 */
export function featureMessages(locale: Locale) {
	return catalogs[locale];
}
/**
 * Composes the complete selected catalog for server requests, client providers and Storybook.
 * @param locale - A supported locale already resolved by the request or preview.
 * @returns Shared/account messages plus domain-owned feature namespaces; no remote loading occurs.
 */
export function localeMessages(locale: Locale) {
	return {
		...messages[locale],
		Account: accountMessages[locale],
		...featureMessages(locale),
	};
}
