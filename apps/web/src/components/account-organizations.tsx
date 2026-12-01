"use client";

import { Button } from "@saas-cook/ui";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { accountDashboardMessages } from "../i18n/account-dashboard";
import { resolveLocale } from "../i18n/locales";
import { DashboardListSearch } from "./dashboard-list-search";
import "./project-list-appearance.css";

/**
 * Shows the current account's organization list and filters it by display name or URL name.
 * @param props - Authorized results, load state, and the action that opens organization creation.
 * @returns The localized Organizations list, search toolbar, and empty states.
 */
export function AccountOrganizations({
	organizations,
	loading,
	loadFailed,
	createAction,
}: {
	organizations: ReadonlyArray<{ id: string; name: string; slug: string }>;
	loading: boolean;
	loadFailed: boolean;
	createAction: ReactNode;
}) {
	const account = useTranslations("Account");
	const t = useTranslations("Organizations");
	const locale = resolveLocale(useLocale());
	const copy = accountDashboardMessages[locale];
	const [search, setSearch] = useState("");
	const query = search.trim().toLocaleLowerCase(locale);
	const visible = organizations.filter(
		({ name, slug }) =>
			name.toLocaleLowerCase(locale).includes(query) || slug.includes(query),
	);

	return (
		<>
			<header className="dashboard-page-header account-section-intro">
				<div>
					<h2>{account("organizations")}</h2>
					<p>{copy.organizationsDescription}</p>
				</div>
				{createAction}
			</header>
			<div className="project-list-toolbar pb-[22px]">
				<DashboardListSearch
					aria-label={t("search")}
					placeholder={t("search")}
					maxLength={120}
					value={search}
					onChange={(event) => setSearch(event.target.value)}
				/>
			</div>
			{!loading && !loadFailed && visible.length === 0 && (
				<div className="dashboard-empty dashboard-empty-card">
					<p role="status">
						{query ? t("noResults") : account("noOrganizations")}
					</p>
					{query && (
						<Button
							className="dashboard-secondary"
							onClick={() => setSearch("")}
						>
							{t("clearSearch")}
						</Button>
					)}
				</div>
			)}
			{visible.length > 0 && (
				<ul className="account-org-list" aria-busy={loading}>
					{visible.map(({ id, name, slug }) => (
						<li key={id} className="project-list-row">
							<a
								className="account-org-link"
								href={`/${locale}/organizations/${id}`}
							>
								<div className="project-list-identity">
									<span className="project-list-mark" aria-hidden="true">
										{name.charAt(0).toLocaleUpperCase(locale)}
									</span>
									<div>
										<h3 className="project-list-title">{name}</h3>
										<p className="account-org-slug">{slug}</p>
									</div>
								</div>
								<span aria-hidden="true">↗</span>
							</a>
						</li>
					))}
				</ul>
			)}
		</>
	);
}
