import { Button } from "@saas-cook/ui";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { localeMessages } from "../i18n/catalogs";
import { resolveLocale } from "../i18n/locales";
import { AccountOrganizations } from "./account-organizations";
import "./account-dashboard.css";
import "./dashboard.css";

function OrganizationsExample({
	organizations,
}: Pick<Parameters<typeof AccountOrganizations>[0], "organizations">) {
	const t = useTranslations("Organizations");
	return (
		<div className="dashboard-content account-dashboard">
			<AccountOrganizations
				organizations={organizations}
				loading={false}
				loadFailed={false}
				createAction={<Button>{t("newOrganization")}</Button>}
			/>
		</div>
	);
}

const meta = {
	title: "Dashboard/Organizations",
	component: OrganizationsExample,
	decorators: [
		(Story, context) => {
			const locale = resolveLocale(context.globals.locale);
			return (
				<NextIntlClientProvider
					locale={locale}
					messages={localeMessages(locale)}
					timeZone="UTC"
				>
					<Story />
				</NextIntlClientProvider>
			);
		},
	],
} satisfies Meta<typeof OrganizationsExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SearchableList: Story = {
	args: {
		organizations: [
			{ id: "studio", name: "North Studio", slug: "north-studio" },
			{ id: "workshop", name: "South Workshop", slug: "south-workshop" },
		],
	},
};

export const NoOrganizations: Story = {
	args: { organizations: [] },
};
