"use client";

import { createApiClient } from "@saas-cook/api/client";
import { productLogoPath } from "@saas-cook/config/client";
import type { readDashboardFeatures } from "@saas-cook/config/server";
import { Button, NativeSelect, NativeSelectOption } from "@saas-cook/ui";
import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";
import { NotificationBell } from "../features/notifications/bell";
import { resolveLocale } from "../i18n/locales";
import { identityClient } from "../lib/identity-client";
import { AppName } from "./app-brand";
import "./breadcrumbs.css";
import "./dashboard.css";
import "./feature-ui.css";
import { UserAvatar } from "./user-avatar";

type DashboardFeatures = ReturnType<typeof readDashboardFeatures>;
const Features = createContext<Partial<DashboardFeatures>>({});

/** Returns the dashboard feature switches supplied by the server layout. */
export function useDashboardFeatures() {
	return useContext(Features);
}

/** Supplies the server dashboard feature switches to the dashboard and its routes. */
export function DashboardFeaturesProvider({
	features,
	children,
}: {
	features: DashboardFeatures;
	children: ReactNode;
}) {
	return <Features.Provider value={features}>{children}</Features.Provider>;
}

function NavigationIcon({
	kind,
}: {
	kind:
		| "account"
		| "organization"
		| "projects"
		| "customers"
		| "billing"
		| "usage"
		| "search"
		| "keys"
		| "data"
		| "settings";
}) {
	const icons = {
		account: (
			<>
				<circle cx="12" cy="8" r="3.5" />
				<path d="M5 21v-3a7 7 0 0 1 14 0v3" />
			</>
		),
		organization: (
			<path d="M4 21V4a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v17M2 21h20M9 21v-5h6v5M8 7h2m4 0h2M8 11h2m4 0h2" />
		),
		projects: (
			<>
				<rect x="3" y="3" width="7" height="7" rx="1.5" />
				<rect x="14" y="3" width="7" height="7" rx="1.5" />
				<rect x="3" y="14" width="7" height="7" rx="1.5" />
				<rect x="14" y="14" width="7" height="7" rx="1.5" />
			</>
		),
		customers: (
			<>
				<circle cx="9" cy="8" r="3" />
				<path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 4v2" />
			</>
		),
		billing: (
			<>
				<rect x="2" y="4" width="20" height="16" rx="2" />
				<path d="M2 9h20M6 15h4" />
			</>
		),
		usage: <path d="M3 3v18h18M7 17v-5M12 17V8M17 17V4" />,
		search: (
			<>
				<circle cx="10.5" cy="10.5" r="7.5" />
				<path d="m16 16 5 5" />
			</>
		),
		keys: (
			<>
				<circle cx="7.5" cy="15.5" r="4.5" />
				<path d="m11 12 9-9h2v4h-3v3h-3l-2 2" />
			</>
		),
		data: <path d="M8 3v14m-5-5 5 5 5-5M16 21V7m-5 5 5-5 5 5" />,
		settings: (
			<>
				<path d="M4 3v8m0 6v4M12 3v2m0 6v10M20 3v10m0 6v2" />
				<circle cx="4" cy="14" r="3" />
				<circle cx="12" cy="8" r="3" />
				<circle cx="20" cy="16" r="3" />
			</>
		),
	};
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			aria-hidden="true"
		>
			{icons[kind]}
		</svg>
	);
}

export function DashboardShell({
	section,
	organizationId,
	organizationName,
	projectName,
	children,
}: {
	section:
		| "account"
		| "organization"
		| "projects"
		| "customers"
		| "billing"
		| "usage"
		| "search"
		| "keys"
		| "data"
		| "settings";
	organizationId?: string;
	organizationName?: string;
	projectName?: string;
	children: ReactNode;
}) {
	const { data: session } = identityClient.useSession();
	const [organizations, setOrganizations] = useState<
		Array<{ id: string; name: string }>
	>([]);
	const [state, setState] = useState<"loading" | "ready" | "error">("loading");
	const [retry, setRetry] = useState(0);
	const pendingMfa = Boolean(
		session?.user.twoFactorEnabled &&
			!(session.session as { mfa?: boolean }).mfa,
	);
	const sessionId = session?.session.id;
	useEffect(() => {
		void retry;
		let active = true;
		setOrganizations([]);
		if (!sessionId || pendingMfa) {
			setState("ready");
			return;
		}
		setState("loading");
		void createApiClient(`${window.location.origin}/api/rpc`)
			.organizations.list({})
			.then((items) => {
				if (active) {
					setOrganizations(items);
					setState("ready");
				}
			})
			.catch(() => {
				if (active) setState("error");
			});
		return () => {
			active = false;
		};
	}, [sessionId, pendingMfa, retry]);
	return (
		<DashboardFrame
			section={section}
			organizationId={organizationId}
			projectName={projectName}
			organizations={organizations.map((item) =>
				item.id === organizationId && organizationName
					? { ...item, name: organizationName }
					: item,
			)}
			state={state}
			pendingMfa={pendingMfa}
			user={session?.user}
			onRetry={() => setRetry((value) => value + 1)}
		>
			{children}
		</DashboardFrame>
	);
}

// Presentation is separate so stories can exercise real navigation states without identity mocks.
export function DashboardFrame({
	section,
	organizationId,
	projectName,
	children,
	organizations,
	state,
	pendingMfa = false,
	user,
	onRetry,
}: {
	section:
		| "account"
		| "organization"
		| "projects"
		| "customers"
		| "billing"
		| "usage"
		| "search"
		| "keys"
		| "data"
		| "settings";
	organizationId?: string;
	projectName?: string;
	children: ReactNode;
	organizations: Array<{ id: string; name: string }>;
	state: "loading" | "ready" | "error";
	pendingMfa?: boolean;
	user?: {
		id?: string;
		name?: string | null;
		email: string;
		image?: string | null;
	};
	onRetry: () => void;
}) {
	const locale = resolveLocale(useLocale());
	const copy = useTranslations("Navigation");
	const customers = useTranslations("Customers");
	const sectionLabel =
		section === "customers"
			? customers("title")
			: copy(section === "settings" ? "organizationSettings" : section);
	const name = useContext(AppName);
	const [open, setOpen] = useState(false);
	const current = organizations.find((item) => item.id === organizationId);
	const organizationPath = `/${locale}/organizations/${organizationId}`;
	const features = useDashboardFeatures();
	const sectionVisibility = {
		...features,
		account: true,
		organization: true,
		projects: true,
		settings: features.data,
		usage: features.billing,
	};
	const link = (kind: typeof section, label: string, href: string) =>
		sectionVisibility[kind] === false ? null : (
			<a
				className="dashboard-nav-link"
				href={href}
				aria-current={section === kind ? "page" : undefined}
			>
				<NavigationIcon kind={kind} />
				<span>{label}</span>
			</a>
		);
	return (
		<div className="dashboard-shell" lang={locale}>
			<a href="#dashboard-content" className="dashboard-skip">
				{copy("skip")}
			</a>
			<header className="dashboard-mobile-bar">
				<span className="dashboard-brand">
					<span className="dashboard-brand-mark" aria-hidden="true">
						<Image src={productLogoPath} width={19} height={25} alt="" />
					</span>
					{name}
				</span>
				<Button
					variant="ghost"
					size="plain"
					type="button"
					className="dashboard-icon-button"
					aria-label={copy("menu")}
					aria-expanded={open}
					aria-controls="dashboard-sidebar"
					onClick={() => setOpen(!open)}
					onKeyDown={(event) => {
						if (event.key === "Escape") setOpen(false);
					}}
				>
					<svg
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
						aria-hidden="true"
					>
						<path
							d={open ? "m6 6 12 12M6 18 18 6" : "M4 6h16M4 12h16M4 18h16"}
						/>
					</svg>
				</Button>
			</header>
			<aside
				id="dashboard-sidebar"
				className={`dashboard-sidebar${open ? " is-open" : ""}`}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						setOpen(false);
						document
							.querySelector<HTMLButtonElement>(".dashboard-mobile-bar button")
							?.focus();
					}
				}}
			>
				<a
					className="dashboard-brand dashboard-desktop-brand"
					href={`/${locale}/account`}
				>
					<span className="dashboard-brand-mark" aria-hidden="true">
						<Image src={productLogoPath} width={19} height={25} alt="" />
					</span>
					<span>{name}</span>
				</a>
				<div className="dashboard-org-switch">
					<label htmlFor="dashboard-organization">{copy("context")}</label>
					<NativeSelect
						id="dashboard-organization"
						value={organizationId ?? ""}
						disabled={state === "loading" || pendingMfa}
						onChange={(event) => {
							if (event.target.value)
								window.location.assign(
									`/${locale}/organizations/${event.target.value}${section === "projects" ? "/projects" : section === "customers" ? "/customers" : section === "billing" ? "/billing" : section === "usage" ? "/usage" : section === "search" ? "/search" : section === "keys" ? "/keys" : section === "data" ? "/data" : section === "settings" ? "/settings" : ""}`,
								);
						}}
					>
						<NativeSelectOption value="" disabled={Boolean(organizationId)}>
							{state === "loading" ? copy("loading") : copy("choose")}
						</NativeSelectOption>
						{organizationId && !current && (
							<NativeSelectOption value={organizationId}>
								{copy("selected")}
							</NativeSelectOption>
						)}
						{organizations.map((item) => (
							<NativeSelectOption key={item.id} value={item.id}>
								{item.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
					{state === "error" && (
						<p className="dashboard-sidebar-note">
							{copy("failed")}{" "}
							<Button
								variant="ghost"
								size="plain"
								type="button"
								className="underline"
								onClick={onRetry}
							>
								{copy("retry")}
							</Button>
						</p>
					)}
				</div>
				<nav aria-label={copy("navigation")}>
					{organizationId && (
						<>
							<p className="dashboard-nav-label">{copy("work")}</p>
							{link("search", copy("search"), `${organizationPath}/search`)}
							{link(
								"projects",
								copy("projects"),
								`${organizationPath}/projects`,
							)}
							{link(
								"customers",
								customers("title"),
								`${organizationPath}/customers`,
							)}
							{link("billing", copy("billing"), `${organizationPath}/billing`)}
							{link("usage", copy("usage"), `${organizationPath}/usage`)}
							{link("keys", copy("keys"), `${organizationPath}/keys`)}
							{link("data", copy("data"), `${organizationPath}/data`)}
							{link(
								"settings",
								copy("settings"),
								`${organizationPath}/settings`,
							)}

							{link(
								"organization",
								copy("organizationSettings"),
								organizationPath,
							)}
						</>
					)}
					<p className="dashboard-nav-label">{copy("personal")}</p>
					{link("account", copy("account"), `/${locale}/account`)}
					{!pendingMfa && (
						<a
							className="dashboard-manage-link"
							href={`/${locale}/account#organizations`}
						>
							{copy("manage")}
							<span aria-hidden="true">↗</span>
						</a>
					)}
				</nav>
				<div className="dashboard-sidebar-footer">
					{user && (
						<>
							<div className="dashboard-footer-links">
								<a href={`/${locale}/help`}>{copy("help")}</a>
							</div>
							<div className="dashboard-user-row">
								<a href={`/${locale}/account`} className="dashboard-user">
									<UserAvatar user={user} />
									<span>
										<strong>{user.name || copy("account")}</strong>
										<small>{user.email}</small>
									</span>
								</a>
								{organizationId && !pendingMfa && (
									<NotificationBell
										key={`${organizationId}:${user.id ?? user.email}`}
										organizationId={organizationId}
									/>
								)}
							</div>
						</>
					)}
				</div>
			</aside>
			<div className="dashboard-body">
				{projectName && organizationId ? (
					<nav
						className="dashboard-location breadcrumbs"
						aria-label={copy("breadcrumb")}
					>
						<span className="breadcrumbs-label">
							{current?.name ?? copy("selected")}
						</span>
						<span className="breadcrumbs-separator" aria-hidden="true">
							/
						</span>
						<Link
							className="breadcrumbs-link"
							href={`${organizationPath}/projects`}
						>
							{sectionLabel}
						</Link>
						<span className="breadcrumbs-separator" aria-hidden="true">
							/
						</span>
						<strong className="breadcrumbs-current" aria-current="page">
							{projectName}
						</strong>
					</nav>
				) : (
					<div className="dashboard-location">
						<span>
							{!organizationId
								? copy("personal")
								: (current?.name ?? copy("selected"))}
						</span>
						<span aria-hidden="true">/</span>
						<strong>{sectionLabel}</strong>
					</div>
				)}
				<main
					id="dashboard-content"
					tabIndex={-1}
					className="dashboard-content"
				>
					{children}
				</main>
			</div>
		</div>
	);
}
