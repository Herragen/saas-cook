"use client";

import type { ProjectDto } from "@saas-cook/api-contracts";
import {
	projectDescription,
	projectSettingsUpdate,
	resourceName,
} from "@saas-cook/api-contracts/inputs/resources";
import {
	Badge,
	Button,
	Checkbox,
	Input,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
	Textarea,
} from "@saas-cook/ui";
import { Copy, FileText, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { DashboardListSearch } from "../../components/dashboard-list-search";
import { DashboardShell } from "../../components/dashboard-shell";
import "../../components/project-list-appearance.css";
import { bridgePath, runtimePath } from "../../dxp/assets.mts";
import { ResourceActivity } from "../platform/activity";
import { api, previewBridgeAnchor, websiteError } from "./client";
import { ConnectPageDialog } from "./connect-page-dialog";
import { PageTools } from "./page-tools";

type Props = { organizationId: string; projectId: string };
type Pages = Awaited<ReturnType<ReturnType<typeof api>["pages"]["list"]>>;
type Settings = Awaited<
	ReturnType<ReturnType<typeof api>["projects"]["domains"]>
>;
type ErrorKey = ReturnType<typeof websiteError>;

const tabs = ["pages", "settings", "integration", "activity"] as const;

/** Open an authorized Project and its Pages, settings, installation and activity tabs. */
export function ProjectWebsite({
	organizationId,
	projectId,
	appOrigin,
}: Props & { appOrigin?: string }) {
	const locale = useLocale();
	const t = useTranslations("ProjectWebsites");
	const query = useSearchParams().get("tab");
	const tab = tabs.find((item) => item === query) ?? "pages";
	const [project, setProject] = useState<ProjectDto>();
	const [error, setError] = useState<ErrorKey>();
	const projectsHref = `/${locale}/organizations/${organizationId}/projects`;
	const base = `${projectsHref}/${projectId}`;

	useEffect(() => {
		let active = true;
		void api()
			.projects.get({ organizationId, id: projectId })
			.then((value) => {
				if (active) setProject(value);
			})
			.catch((failure) => {
				if (active) setError(websiteError(failure));
			});
		return () => {
			active = false;
		};
	}, [organizationId, projectId]);

	return (
		<DashboardShell
			section="projects"
			organizationId={organizationId}
			projectName={project?.name}
		>
			{error && (
				<p role="alert" className="text-destructive">
					{t(error)}
				</p>
			)}
			{!project && !error && <p role="status">{t("loading")}</p>}
			{project && (
				<div className="grid gap-5">
					<header className="flex flex-wrap items-start justify-between gap-4">
						<div className="grid min-w-0 flex-1 gap-2">
							<h1 className="text-2xl font-semibold wrap-anywhere">
								{project.name}
							</h1>
							{project.description && (
								<p className="dashboard-description whitespace-pre-wrap wrap-anywhere">
									{project.description}
								</p>
							)}
						</div>
						{tab === "pages" && project.primaryDomain && (
							<ConnectPageDialog
								key={base}
								organizationId={organizationId}
								projectId={projectId}
								base={base}
							/>
						)}
					</header>
					<Tabs
						value={tab}
						onValueChange={(value) => {
							window.history.pushState(
								null,
								"",
								value === "pages" ? base : `${base}?tab=${value}`,
							);
						}}
					>
						<TabsList variant="line" aria-label={t("navigate")}>
							{tabs.map((item) => (
								<TabsTrigger key={item} value={item}>
									{t(item)}
								</TabsTrigger>
							))}
						</TabsList>
						<TabsContent value="pages">
							<PagesList
								key={base}
								organizationId={organizationId}
								projectId={projectId}
								base={base}
							/>
						</TabsContent>
						<TabsContent value="settings">
							<WebsiteSettings
								project={project}
								onSave={({ name, description, primaryDomain, version }) =>
									setProject(
										(previous) =>
											previous && {
												...previous,
												name,
												description,
												primaryDomain,
												version,
											},
									)
								}
							/>
						</TabsContent>
						<TabsContent value="integration">
							<Integration project={project} appOrigin={appOrigin} />
						</TabsContent>
						<TabsContent value="activity">
							<ResourceActivity
								organizationId={organizationId}
								resourceType="project"
								resourceId={projectId}
							/>
						</TabsContent>
					</Tabs>
				</div>
			)}
		</DashboardShell>
	);
}

function PagesList({
	organizationId,
	projectId,
	base,
}: Props & { base: string }) {
	const t = useTranslations("ProjectWebsites");
	const locale = useLocale();
	const updatedDate = new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
	const [page, setPage] = useState<Pages>();
	const [search, setSearch] = useState("");
	const [includeArchived, setIncludeArchived] = useState(false);
	const [updated, setUpdated] = useState(0);
	const searchInput = useRef<HTMLInputElement>(null);
	const [loading, setLoading] = useState(false);
	const [listError, setListError] = useState<ErrorKey>();
	const sequence = useRef(0);
	const requestInFlight = useRef(false);
	const activeQuery = useRef<{
		load: () => Promise<void>;
		search: string;
		includeArchived: boolean;
	}>(null);
	const load = useCallback(
		async (cursor?: string) => {
			const request = ++sequence.current;
			requestInFlight.current = true;
			setLoading(true);
			setListError(undefined);
			try {
				const result = await api().pages.list({
					organizationId,
					projectId,
					cursor,
					search,
					includeArchived,
				});
				if (request === sequence.current) {
					setPage((previous) =>
						cursor && previous
							? { ...result, items: [...previous.items, ...result.items] }
							: result,
					);
				}
			} catch (error) {
				if (request === sequence.current) setListError(websiteError(error));
			} finally {
				if (request === sequence.current) {
					requestInFlight.current = false;
					setLoading(false);
				}
			}
		},
		[organizationId, projectId, search, includeArchived],
	);

	useEffect(() => {
		activeQuery.current = { load, search, includeArchived };
		void load();
		return () => {
			activeQuery.current = null;
			sequence.current++;
		};
	}, [load, search, includeArchived]);

	function applyPageChange(id: string, next: Pages["items"][number] | null) {
		const query = activeQuery.current;
		if (!query) return;
		setUpdated((count) => count + 1);
		const visible =
			next && (query.includeArchived || next.status !== "archived");
		const active = document.activeElement;
		if (!visible && active?.closest("tr")?.id === `page-${id}`)
			searchInput.current?.focus();
		setPage(
			(previous) =>
				previous && {
					...previous,
					items: previous.items.flatMap((item) =>
						item.id === id ? (visible ? [next] : []) : [item],
					),
				},
		);
		if (requestInFlight.current || query.search) void query.load();
	}

	return (
		<div className="grid gap-4">
			<div className="project-list-toolbar">
				<DashboardListSearch
					ref={searchInput}
					id="page-search"
					aria-label={t("searchPages")}
					placeholder={t("searchPages")}
					maxLength={120}
					onChange={(event) => {
						const query = event.target.value.trim();
						if (query === search) return;
						sequence.current++;
						setPage(
							(previous) =>
								previous && { ...previous, items: [], nextCursor: null },
						);
						setLoading(true);
						setSearch(query);
					}}
				/>
				<div className="project-list-toolbar-options">
					<label
						className="project-list-checkbox"
						htmlFor="pages-include-archived"
					>
						<Checkbox
							id="pages-include-archived"
							checked={includeArchived}
							onCheckedChange={(checked) => {
								sequence.current++;
								setPage(
									(previous) =>
										previous && { ...previous, items: [], nextCursor: null },
								);
								setLoading(true);
								setIncludeArchived(checked === true);
							}}
						/>
						{t("showArchivedPages")}
					</label>
				</div>
			</div>
			{updated > 0 && (
				<p key={updated} className="sr-only" role="status">
					{t("pageUpdated")}
				</p>
			)}
			{page && !page.primaryDomain && <p>{t("domainRequired")}</p>}
			<div className="grid gap-3" aria-busy={loading}>
				{listError && (
					<p role="alert" className="text-destructive">
						{t(listError)}{" "}
						<Button variant="secondary" onClick={() => void load()}>
							{t("retryPages")}
						</Button>
					</p>
				)}
				{(loading || (!page && !listError)) && (
					<p role="status">{t("loading")}</p>
				)}
				{page && (
					<>
						{!loading &&
							!listError &&
							page.items.length === 0 &&
							(search ? (
								<p>{t("noPagesFound")}</p>
							) : (
								<section
									aria-labelledby="project-pages-empty"
									className="dashboard-empty dashboard-empty-card"
								>
									<h2 id="project-pages-empty">{t("empty")}</h2>
									{page.primaryDomain && <p>{t("emptyHint")}</p>}
								</section>
							))}
						{page.items.length > 0 && (
							<div className="relative min-w-0 overflow-x-auto">
								<table
									className="w-full min-w-lg border-collapse text-start"
									aria-label={t("pages")}
								>
									<thead className="project-list-heading">
										<tr>
											<th scope="col">{t("path")}</th>
											<th scope="col">
												<span className="sr-only">{t("pageBadges")}</span>
											</th>
											<th scope="col">{t("pageStatus")}</th>
											<th scope="col" className="whitespace-nowrap">
												{t("updatedAt")}
											</th>
											<th scope="col">
												<span className="sr-only">{t("pageTools")}</span>
											</th>
										</tr>
									</thead>
									<tbody>
										{page.items.map((item) => {
											const status =
												item.status === "archived"
													? "pageArchived"
													: item.status === "inactive"
														? "pageInactive"
														: item.publishedPath
															? "pagePublished"
															: "draft";
											const statusTone =
												status === "pagePublished"
													? "projects-status-active"
													: status === "pageInactive"
														? "projects-status-inactive"
														: "projects-status-archived";
											const suffix =
												item.includeSubpages && !item.path.endsWith("/")
													? "/"
													: "";
											const path = `${page.primaryDomain ?? ""}${item.path}${suffix}`;
											return (
												<tr
													key={item.id}
													id={`page-${item.id}`}
													className="project-list-row"
												>
													<td className="w-full py-4 ps-4 pe-2.5">
														<div className="project-list-identity items-center">
															<span
																className="project-list-mark"
																aria-hidden="true"
															>
																<FileText className="size-4" />
															</span>
															<Link
																className="project-list-title rounded-sm underline-offset-3 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
																href={`${base}/pages/${item.id}`}
															>
																{path}
															</Link>
														</div>
													</td>
													<td className="px-2.5 py-4">
														<div className="grid justify-items-start gap-1">
															{item.includeSubpages && (
																<Badge
																	variant="accent"
																	className="whitespace-nowrap"
																>
																	{t("subpagesIncluded")}
																</Badge>
															)}
															{item.hasUnpublishedChanges && (
																<Badge
																	variant="warning"
																	className="whitespace-nowrap"
																>
																	<Info
																		aria-hidden="true"
																		className="size-3 shrink-0"
																	/>
																	{t("unpublishedChanges")}
																</Badge>
															)}
														</div>
													</td>
													<td className="px-2.5 py-4">
														<span
															className={`dashboard-badge projects-status ${statusTone}`}
														>
															<span aria-hidden="true" />
															{t(status)}
														</span>
													</td>
													<td className="whitespace-nowrap px-2.5 py-4">
														<time
															className="project-list-updated"
															dateTime={item.updatedAt}
														>
															{updatedDate.format(new Date(item.updatedAt))}
														</time>
													</td>
													<td className="py-4 ps-2.5 pe-4 text-end">
														<PageTools
															organizationId={organizationId}
															projectId={projectId}
															page={item}
															name={path}
															onChange={(next) =>
																applyPageChange(item.id, next)
															}
															onFocusFallback={() =>
																searchInput.current?.focus()
															}
														/>
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						)}
						{page.nextCursor && (
							<Button
								variant="secondary"
								className="justify-self-start"
								disabled={loading}
								onClick={() => {
									if (page.nextCursor) void load(page.nextCursor);
								}}
							>
								{t("more")}
							</Button>
						)}
					</>
				)}
			</div>
		</div>
	);
}

function WebsiteSettings({
	project,
	onSave,
}: {
	project: ProjectDto;
	onSave: (
		value: Pick<
			ProjectDto,
			"name" | "description" | "primaryDomain" | "version"
		>,
	) => void;
}) {
	const t = useTranslations("ProjectWebsites");
	const { organizationId, id } = project;
	const [settings, setSettings] = useState<Settings>();
	const [limited, setLimited] = useState(false);
	const [loadError, setLoadError] = useState<ErrorKey>();
	const [feedback, setFeedback] = useState<
		ErrorKey | "invalidDomains" | "invalidDetails"
	>();
	const [pending, setPending] = useState(false);
	const [saved, setSaved] = useState(false);
	useEffect(() => {
		let active = true;
		void api()
			.projects.domains({ organizationId, id })
			.then((result) => {
				if (active) setSettings(result);
			})
			.catch((error) => {
				if (!active) return;
				const key = websiteError(error);
				if (key === "denied") setLimited(true);
				else setLoadError(key);
			});
		return () => {
			active = false;
		};
	}, [organizationId, id]);

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending || (!settings && !limited)) return;
		const fields = new FormData(event.currentTarget);
		const name = resourceName.safeParse(fields.get("name"));
		const description = projectDescription.safeParse(fields.get("description"));
		setSaved(false);
		if (!name.success || !description.success)
			return setFeedback("invalidDetails");
		setPending(true);
		setFeedback(undefined);
		try {
			const primaryDomain = String(fields.get("primary") ?? "").trim();
			const additionalDomains = String(fields.get("additional") ?? "")
				.split(/\r?\n/)
				.map((hostname) => hostname.trim())
				.filter(Boolean);
			if (
				settings &&
				(settings.primaryDomain || primaryDomain || additionalDomains.length)
			) {
				const next = projectSettingsUpdate.safeParse({
					id,
					version: settings.version,
					name: name.data,
					description: description.data,
					primaryDomain,
					additionalDomains,
				});
				if (!next.success) return setFeedback("invalidDomains");
				const result = await api().projects.setDomains({
					organizationId,
					...next.data,
				});
				setSettings(result);
				onSave(result);
			} else {
				const result = await api().projects.update({
					organizationId,
					id,
					version: settings?.version ?? project.version,
					name: name.data,
					description: description.data,
				});
				setSettings((previous) => previous && { ...previous, ...result });
				onSave(result);
			}
			setSaved(true);
		} catch (error) {
			setFeedback(websiteError(error));
		} finally {
			setPending(false);
		}
	}

	const value = settings ?? project;
	return (
		<div className="grid gap-4">
			{loadError && (
				<p role="alert" className="text-destructive">
					{t(loadError)}
				</p>
			)}
			{!settings && !limited && !loadError && (
				<p role="status">{t("loading")}</p>
			)}
			{limited && (
				<p className="text-muted-foreground">{t("domainsManageOnly")}</p>
			)}
			{(settings || limited) && (
				<form
					key={value.version}
					className="grid max-w-lg gap-4"
					onSubmit={save}
				>
					<div className="grid gap-2">
						<label
							htmlFor="settings-project-name"
							className="text-[13px] font-medium"
						>
							{t("name")}
						</label>
						<Input
							id="settings-project-name"
							name="name"
							defaultValue={value.name}
							required
							maxLength={80}
							disabled={pending}
						/>
					</div>
					<div className="grid gap-2">
						<label
							htmlFor="settings-project-description"
							className="text-[13px] font-medium"
						>
							{t("description")}
						</label>
						<Textarea
							id="settings-project-description"
							name="description"
							defaultValue={value.description}
							rows={3}
							maxLength={4000}
							disabled={pending}
						/>
					</div>
					{settings && (
						<>
							<div className="grid gap-2">
								<label
									htmlFor="primary-domain"
									className="text-[13px] font-medium"
								>
									{t("primary")}
								</label>
								<Input
									id="primary-domain"
									name="primary"
									defaultValue={settings.primaryDomain ?? ""}
									placeholder="example.com"
									maxLength={253}
									disabled={pending}
								/>
							</div>
							<div className="grid gap-2">
								<label
									htmlFor="additional-domains"
									className="text-[13px] font-medium"
								>
									{t("additional")}
								</label>
								<Textarea
									id="additional-domains"
									name="additional"
									defaultValue={settings.additionalDomains.join("\n")}
									rows={4}
									disabled={pending}
								/>
							</div>
						</>
					)}
					<Button
						type="submit"
						className="justify-self-start"
						disabled={pending}
					>
						{pending ? t("saving") : t("saveSettings")}
					</Button>
				</form>
			)}
			{feedback && (
				<p role="alert" className="text-destructive">
					{t(feedback)}
				</p>
			)}
			{saved && <p role="status">{t("savedSettings")}</p>}
		</div>
	);
}

function Integration({
	project,
	appOrigin,
}: {
	project: ProjectDto;
	appOrigin?: string;
}) {
	const t = useTranslations("ProjectWebsites");
	const [state, setState] = useState<"copied" | "copyFailed">();
	const focusSecuritySettings = useCallback(
		(heading: HTMLHeadingElement | null) => {
			if (heading && window.location.hash === `#${previewBridgeAnchor}`) {
				heading.focus({ preventScroll: true });
				heading.scrollIntoView();
			}
		},
		[],
	);
	if (!project.primaryDomain) return <p>{t("domainRequired")}</p>;
	const origin = appOrigin || window.location.origin;
	const scripts = [
		`<script defer src="${origin}${runtimePath}"></script>`,
		`<script defer crossorigin="anonymous" src="${origin}/dxp/projects/${project.id}/loader.js"></script>`,
		`<script defer src="${origin}${bridgePath}" data-parent-origin="${origin}"></script>`,
	].join("\n");
	return (
		<section className="grid gap-4">
			<h2 className="text-xl font-semibold">{t("installation")}</h2>
			<p>{t("installIntro")}</p>
			<ul className="list-disc space-y-1 ps-5">
				<li>{t("installPaste")}</li>
				<li>{t("installVerify")}</li>
				<li>{t("installDebug")}</li>
			</ul>
			<div
				role="alert"
				className="flex items-start gap-3 rounded-md border border-warning/30 bg-warning-surface p-4 text-sm text-warning-foreground"
			>
				<TriangleAlert aria-hidden="true" className="size-5 shrink-0" />
				<div className="grid gap-2">
					<h3
						ref={focusSecuritySettings}
						id={previewBridgeAnchor}
						tabIndex={-1}
						className="scroll-mt-4 font-semibold"
					>
						{t("installSecurity")}
					</h3>
					<p>{t("installWarning", { origin })}</p>
				</div>
			</div>
			<label htmlFor="installation-scripts" className="grid gap-2">
				<span className="text-base font-semibold">{t("installScripts")}</span>
				<Textarea
					id="installation-scripts"
					readOnly
					value={scripts}
					className="font-mono"
					rows={5}
				/>
			</label>
			<Button
				type="button"
				variant="secondary"
				className="justify-self-start gap-2"
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(scripts);
						setState("copied");
					} catch {
						setState("copyFailed");
					}
				}}
			>
				<Copy aria-hidden="true" className="size-4" />
				{t("copy")}
			</Button>
			{state && <p role="status">{t(state)}</p>}
		</section>
	);
}
