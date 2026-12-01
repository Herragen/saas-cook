import type { OrganizationSnapshotDto } from "@saas-cook/api-contracts";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { NextIntlClientProvider, useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { localeMessages } from "../i18n/catalogs";
import { resolveLocale } from "../i18n/locales";
import { organizationDashboardCopy } from "../i18n/organization-dashboard";
import {
	ConfirmDialog,
	MemberRow,
	OrganizationBrandingForm,
	RenameOrganizationForm,
	TeamCard,
} from "./organization";
import "./dashboard.css";

const membership = {
	id: "00000000-0000-4000-8000-000000000001",
	userId: "synthetic-owner",
	email: "alex@example.test",
	role: "owner" as const,
	status: "active",
	billable: true,
};
const otherMember = {
	...membership,
	id: "00000000-0000-4000-8000-000000000002",
	userId: "synthetic-member",
	email: "maria@example.test",
	role: "member" as const,
};
const team = {
	id: "00000000-0000-4000-8000-000000000003",
	name: "Product design",
	membershipIds: [membership.id],
};
const initial: OrganizationSnapshotDto = {
	organization: {
		id: "00000000-0000-4000-8000-000000000004",
		name: "Synthetic studio",
		slug: "synthetic-studio",
		status: "active",
	},
	membership,
	members: [membership, otherMember],
	invitations: [],
	teams: [team],
	transfers: [],
	seats: { occupied: 2, capacity: 5 },
};

function MemberTeamExample({
	mode,
}: {
	mode: "members" | "team" | "empty-team";
}) {
	const locale = resolveLocale(useLocale());
	const copy = organizationDashboardCopy[locale];
	const t = useTranslations("Account");
	const [snapshot, setSnapshot] = useState<OrganizationSnapshotDto>({
		...initial,
		teams: [
			{
				...team,
				membershipIds: mode === "empty-team" ? [] : team.membershipIds,
			},
		],
	});
	const [confirmation, setConfirmation] =
		useState<Parameters<typeof ConfirmDialog>[0]["value"]>(null);
	const [message, setMessage] = useState("");
	const run: Parameters<typeof MemberRow>[0]["run"] = async (_scope, value) => {
		setSnapshot((current) => ({
			...current,
			members:
				value.action === "membership"
					? current.members.map((member) =>
							member.id === value.membershipId
								? { ...member, role: value.role, status: value.status }
								: member,
						)
					: current.members,
			teams:
				value.action === "removeTeam"
					? []
					: current.teams.map((item) => ({
							...item,
							membershipIds:
								value.action === "addTeamMember"
									? [...item.membershipIds, value.membershipId]
									: value.action === "removeTeamMember"
										? item.membershipIds.filter(
												(id) => id !== value.membershipId,
											)
										: item.membershipIds,
						})),
		}));
		setMessage(t("saved"));
		setConfirmation(null);
		return true;
	};
	const confirm: Parameters<typeof MemberRow>[0]["confirm"] = (
		scope,
		value,
		description,
		title = copy.confirmChange,
	) => setConfirmation({ scope, value, description, title });
	return (
		<div
			className="dashboard-shell"
			style={{ display: "block", minHeight: 400 }}
		>
			<div className="org-page" style={{ padding: 24 }}>
				<div className="dashboard-section-heading">
					<h2>{t(mode === "members" ? "members" : "teams")}</h2>
					<p className="dashboard-description">
						{mode === "members"
							? copy.membersDescription
							: copy.teamsDescription}
					</p>
				</div>
				{message && (
					<p className="dashboard-notice" role="status">
						{message}
					</p>
				)}
				{mode === "members" ? (
					<ul className="org-members">
						{snapshot.members.map((member) => (
							<MemberRow
								key={member.id}
								member={member}
								currentId={membership.id}
								busy={false}
								run={run}
								confirm={confirm}
							/>
						))}
					</ul>
				) : (
					snapshot.teams.map((item) => (
						<TeamCard
							key={item.id}
							team={item}
							snapshot={snapshot}
							busy={false}
							run={run}
							confirm={confirm}
						/>
					))
				)}
				<ConfirmDialog
					value={confirmation}
					busy={false}
					feedback={null}
					onCancel={() => setConfirmation(null)}
					onConfirm={() => {
						if (confirmation) void run(confirmation.scope, confirmation.value);
					}}
				/>
			</div>
		</div>
	);
}

function IdentityExample({ busy }: { busy: boolean }) {
	const t = useTranslations("OrganizationSettings");
	const account = useTranslations("Account");
	const [name, setName] = useState(initial.organization.name);
	const [branding, setBranding] =
		useState<OrganizationSnapshotDto["branding"]>(null);
	const [saved, setSaved] = useState<string>();
	const run: Parameters<typeof RenameOrganizationForm>[0]["run"] = async (
		scope,
		command,
	) => {
		if (command.action === "rename") setName(command.name);
		else if (command.action === "branding") {
			const { primaryColor, secondaryColor, accentColor, expectedVersion } =
				command;
			setBranding({
				primaryColor,
				secondaryColor,
				accentColor,
				version: expectedVersion + 1,
			});
		} else return false;
		setSaved(scope);
		return true;
	};
	return (
		<div className="dashboard-shell" style={{ display: "block" }}>
			<div className="org-page" style={{ padding: 24 }}>
				<div className="dashboard-section-heading">
					<h2>{t("identity")}</h2>
				</div>
				<RenameOrganizationForm name={name} busy={busy} run={run} />
				{saved === "rename" && <p role="status">{account("saved")}</p>}
				<section className="org-branding" aria-labelledby="story-branding">
					<h3 id="story-branding">{t("branding")}</h3>
					<OrganizationBrandingForm branding={branding} busy={busy} run={run} />
					{saved === "branding" && <p role="status">{account("saved")}</p>}
				</section>
			</div>
		</div>
	);
}

function OrganizationExample({
	mode,
}: {
	mode: "members" | "team" | "empty-team" | "identity" | "saving-identity";
}) {
	if (mode === "identity" || mode === "saving-identity")
		return <IdentityExample busy={mode === "saving-identity"} />;
	return <MemberTeamExample mode={mode} />;
}

const meta = {
	title: "Dashboard/Organization interactions",
	component: OrganizationExample,
	parameters: { layout: "padded" },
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
} satisfies Meta<typeof OrganizationExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MemberActions: Story = { args: { mode: "members" } };
export const TeamMembership: Story = { args: { mode: "team" } };
export const EmptyTeam: Story = { args: { mode: "empty-team" } };
export const SpanishMembers: Story = {
	args: { mode: "members" },
	globals: { locale: "es" },
};
export const DarkTeam: Story = {
	args: { mode: "team" },
	globals: { mode: "dark" },
};

export const OrganizationIdentity: Story = {
	args: { mode: "identity" },
};
export const SavingOrganizationIdentity: Story = {
	args: { mode: "saving-identity" },
};
