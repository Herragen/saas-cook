import { messages } from "@saas-cook/ui/messages";
import { accountMessages } from "./account";
import type { Locale } from "./locales";
import deAccountDashboard from "./messages/de/account-dashboard.json";
import deApiKeys from "./messages/de/api-keys.json";
import deBilling from "./messages/de/billing.json";
import deCustomers from "./messages/de/customers.json";
import deDataJobs from "./messages/de/data-jobs.json";
import deDiscovery from "./messages/de/discovery.json";
import deFeatureUi from "./messages/de/feature-ui.json";
import deLanguageRegion from "./messages/de/language-region.json";
import deNavigation from "./messages/de/navigation.json";
import deNotifications from "./messages/de/notifications.json";
import deOrganizationSettings from "./messages/de/organization-settings.json";
import deOrganizations from "./messages/de/organizations.json";
import dePersonalSettings from "./messages/de/personal-settings.json";
import dePrivacy from "./messages/de/privacy.json";
import deProjectSettings from "./messages/de/project-settings.json";
import dePublicPages from "./messages/de/public-pages.json";
import enAccountDashboard from "./messages/en/account-dashboard.json";
import enApiKeys from "./messages/en/api-keys.json";
import enBilling from "./messages/en/billing.json";
import enCustomers from "./messages/en/customers.json";
import enDataJobs from "./messages/en/data-jobs.json";
import enDiscovery from "./messages/en/discovery.json";
import enFeatureUi from "./messages/en/feature-ui.json";
import enLanguageRegion from "./messages/en/language-region.json";
import enNavigation from "./messages/en/navigation.json";
import enNotifications from "./messages/en/notifications.json";
import enOrganizationSettings from "./messages/en/organization-settings.json";
import enOrganizations from "./messages/en/organizations.json";
import enPersonalSettings from "./messages/en/personal-settings.json";
import enPrivacy from "./messages/en/privacy.json";
import enProjectSettings from "./messages/en/project-settings.json";
import enPublicPages from "./messages/en/public-pages.json";
import esAccountDashboard from "./messages/es/account-dashboard.json";
import esApiKeys from "./messages/es/api-keys.json";
import esBilling from "./messages/es/billing.json";
import esCustomers from "./messages/es/customers.json";
import esDataJobs from "./messages/es/data-jobs.json";
import esDiscovery from "./messages/es/discovery.json";
import esFeatureUi from "./messages/es/feature-ui.json";
import esLanguageRegion from "./messages/es/language-region.json";
import esNavigation from "./messages/es/navigation.json";
import esNotifications from "./messages/es/notifications.json";
import esOrganizationSettings from "./messages/es/organization-settings.json";
import esOrganizations from "./messages/es/organizations.json";
import esPersonalSettings from "./messages/es/personal-settings.json";
import esPrivacy from "./messages/es/privacy.json";
import esProjectSettings from "./messages/es/project-settings.json";
import esPublicPages from "./messages/es/public-pages.json";
import frAccountDashboard from "./messages/fr/account-dashboard.json";
import frApiKeys from "./messages/fr/api-keys.json";
import frBilling from "./messages/fr/billing.json";
import frCustomers from "./messages/fr/customers.json";
import frDataJobs from "./messages/fr/data-jobs.json";
import frDiscovery from "./messages/fr/discovery.json";
import frFeatureUi from "./messages/fr/feature-ui.json";
import frLanguageRegion from "./messages/fr/language-region.json";
import frNavigation from "./messages/fr/navigation.json";
import frNotifications from "./messages/fr/notifications.json";
import frOrganizationSettings from "./messages/fr/organization-settings.json";
import frOrganizations from "./messages/fr/organizations.json";
import frPersonalSettings from "./messages/fr/personal-settings.json";
import frPrivacy from "./messages/fr/privacy.json";
import frProjectSettings from "./messages/fr/project-settings.json";
import frPublicPages from "./messages/fr/public-pages.json";

const catalogs = {
	en: {
		AccountDashboard: enAccountDashboard,
		Billing: enBilling,
		Customers: enCustomers,
		PersonalSettings: enPersonalSettings,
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
		ProjectSettings: enProjectSettings,
		Navigation: enNavigation,
	},
	es: {
		AccountDashboard: esAccountDashboard,
		Billing: esBilling,
		Customers: esCustomers,
		PersonalSettings: esPersonalSettings,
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
		ProjectSettings: esProjectSettings,
		Navigation: esNavigation,
	},
	fr: {
		AccountDashboard: frAccountDashboard,
		Billing: frBilling,
		Customers: frCustomers,
		PersonalSettings: frPersonalSettings,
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
		ProjectSettings: frProjectSettings,
		Navigation: frNavigation,
	},
	de: {
		AccountDashboard: deAccountDashboard,
		Billing: deBilling,
		Customers: deCustomers,
		PersonalSettings: dePersonalSettings,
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
		ProjectSettings: deProjectSettings,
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
