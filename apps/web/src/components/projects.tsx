"use client";

import { createApiClient } from "@saas-cook/api/client";
import type { ProjectDto } from "@saas-cook/api-contracts";
import {
	Button,
	Checkbox,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	ProjectForm,
	type ProjectFormValues,
} from "@saas-cook/ui";
import { Archive, Power, PowerOff, Trash2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { DashboardShell } from "./dashboard-shell";
import { ProjectListSearch } from "./project-list-search";
import "./project-list-appearance.css";
import "./projects-dashboard.css";

type Feedback = { message: string; failed?: boolean; signIn?: boolean };
type Confirmation = { project: ProjectDto };

export function Projects({ organizationId }: { organizationId: string }) {
	const locale = useLocale();
	const t = useTranslations("Projects");
	const [projects, setProjects] = useState<ProjectDto[]>([]);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	const [search, setSearch] = useState("");
	const [searchDraft, setSearchDraft] = useState("");
	const [includeArchived, setIncludeArchived] = useState(false);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);
	const [focusProjectAction, setFocusProjectAction] = useState(false);
	const [feedback, setFeedback] = useState<
		Record<string, Feedback | undefined>
	>({});
	const [editor, setEditor] = useState(false);
	const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
	const requestSequence = useRef(0);
	const lifetime = useRef(0);
	const busyRef = useRef(false);
	const operationKeys = useRef(new Map<string, string>());
	const editorHeading = useRef<HTMLHeadingElement>(null);
	const newProjectButton = useRef<HTMLButtonElement>(null);
	const queryKey = `${organizationId}:${search}:${includeArchived}`;
	const currentQuery = useRef(queryKey);
	currentQuery.current = queryKey;
	const api = useCallback(
		() => createApiClient(`${window.location.origin}/api/rpc`),
		[],
	);
	const errorFeedback = useCallback(
		(error: unknown): Feedback => {
			const failure = error as { code?: string; message?: string };
			return {
				failed: true,
				signIn: failure.code === "UNAUTHORIZED",
				message: t(
					failure.message === "CAPACITY"
						? "capacity"
						: failure.message === "DISABLED"
							? "projectDisabled"
							: failure.code === "CONFLICT"
								? "conflict"
								: failure.code === "FORBIDDEN" || failure.code === "NOT_FOUND"
									? "permission"
									: failure.code === "UNAUTHORIZED"
										? "reauthenticate"
										: "failed",
				),
			};
		},
		[t],
	);
	const notice = (target: string) => {
		const value = feedback[target];
		return value ? (
			<div
				className={`dashboard-notice projects-feedback${value.failed ? " projects-feedback-error" : ""}`}
				role="status"
				aria-live="polite"
			>
				{value.message}
				{value.signIn && (
					<a
						href={`/${locale}/account#security`}
						target="_blank"
						rel="noreferrer"
						className="projects-feedback-link"
					>
						{t("accountSecurity")}
					</a>
				)}
			</div>
		) : null;
	};
	const load = useCallback(
		async (cursor?: string) => {
			if (currentQuery.current !== queryKey) return;
			const sequence = ++requestSequence.current;
			setLoading(true);
			setFeedback((previous) => ({ ...previous, list: undefined }));
			if (!cursor) {
				setProjects([]);
				setNextCursor(null);
			}
			try {
				const page = await api().projects.list({
					organizationId,
					search,
					includeArchived,
					limit: 20,
					cursor,
				});
				if (
					sequence !== requestSequence.current ||
					currentQuery.current !== queryKey
				)
					return;
				setProjects((previous) =>
					cursor ? [...previous, ...page.items] : page.items,
				);
				setNextCursor(page.nextCursor);
			} catch (error) {
				if (
					sequence === requestSequence.current &&
					currentQuery.current === queryKey
				) {
					setFeedback((previous) => ({
						...previous,
						list: errorFeedback(error),
					}));
				}
			} finally {
				if (
					sequence === requestSequence.current &&
					currentQuery.current === queryKey
				)
					setLoading(false);
			}
		},
		[api, organizationId, search, includeArchived, errorFeedback, queryKey],
	);
	useEffect(() => {
		const query = searchDraft.trim();
		if (busy || query === search) return;
		const timer = setTimeout(() => setSearch(query), 300);
		return () => clearTimeout(timer);
	}, [busy, search, searchDraft]);
	useEffect(() => {
		void load();
		return () => {
			requestSequence.current++;
		};
	}, [load]);
	useEffect(
		() => () => {
			lifetime.current++;
		},
		[],
	);
	useEffect(() => {
		if (editor) editorHeading.current?.focus();
	}, [editor]);
	useEffect(() => {
		if (focusProjectAction && !busy) {
			newProjectButton.current?.focus();
			setFocusProjectAction(false);
		}
	}, [focusProjectAction, busy]);
	function operationKey(signature: string) {
		const existing = operationKeys.current.get(signature);
		if (existing) return existing;
		const key = crypto.randomUUID();
		operationKeys.current.set(signature, key);
		return key;
	}
	async function mutate(
		target: string,
		work: () => Promise<ProjectDto>,
		options: {
			signature?: string;
			closeEditor?: boolean;
		} = {},
	) {
		if (busyRef.current) return false;
		const currentLifetime = lifetime.current;
		busyRef.current = true;
		setBusy(true);
		setFeedback((previous) => ({
			...previous,
			[target]: undefined,
			listAction: undefined,
		}));
		try {
			const updated = await work();
			if (currentLifetime !== lifetime.current) return false;
			if (options.signature) operationKeys.current.delete(options.signature);
			setFeedback((previous) => ({
				...previous,
				listAction: { message: t("saved") },
			}));
			if (options.closeEditor) {
				setEditor(false);
				setFocusProjectAction(true);
			}
			if (target === "confirmation") setFocusProjectAction(true);
			setConfirmation(null);
			if (target === updated.id) {
				// Keep focus on the action trigger when a status change leaves its row visible.
				if (updated.status === "archived" && !includeArchived) {
					setProjects((current) =>
						current.filter((row) => row.id !== updated.id),
					);
					setFocusProjectAction(true);
				} else {
					setProjects((current) =>
						current.map((row) => (row.id === updated.id ? updated : row)),
					);
				}
			} else {
				await load();
			}
			return true;
		} catch (error) {
			if (currentLifetime === lifetime.current)
				setFeedback((previous) => ({
					...previous,
					[target]: errorFeedback(error),
				}));
			return false;
		} finally {
			if (currentLifetime === lifetime.current) {
				busyRef.current = false;
				setBusy(false);
			}
		}
	}
	async function save(value: ProjectFormValues) {
		const signature = `create:${JSON.stringify(value)}`;
		await mutate(
			"editor",
			() =>
				api().projects.create({
					organizationId,
					name: value.name,
					slug: value.slug,
					primaryDomain: value.primaryDomain ?? "",
					description: value.description,
					operationKey: operationKey(signature),
				}),
			{ signature, closeEditor: true },
		);
	}
	function openEditor() {
		if (!editor) {
			for (const signature of operationKeys.current.keys()) {
				if (signature.startsWith("create:"))
					operationKeys.current.delete(signature);
			}
		}
		setFeedback((previous) => ({
			...previous,
			editor: undefined,
			listAction: undefined,
		}));
		setEditor(true);
	}
	function closeEditor() {
		setEditor(false);
		setFocusProjectAction(true);
	}
	function changeStatus(
		project: ProjectDto,
		status: "active" | "inactive" | "archived",
	) {
		void mutate(project.id, () =>
			api().projects.update({
				organizationId,
				id: project.id,
				version: project.version,
				status,
			}),
		);
	}
	function confirmAction() {
		if (!confirmation) return;
		const project = confirmation.project;
		const signature = `delete:${project.id}:${project.version}`;
		void mutate(
			"confirmation",
			() =>
				api().projects.delete({
					organizationId,
					id: project.id,
					version: project.version,
					operationKey: operationKey(signature),
				}),
			{ signature },
		);
	}
	const updatedDate = (value: string) =>
		new Intl.DateTimeFormat(locale, {
			month: "short",
			day: "numeric",
			year: "numeric",
		}).format(new Date(value));

	if (editor) {
		return (
			<DashboardShell section="projects" organizationId={organizationId}>
				<section className="projects-editor" aria-label={t("newProject")}>
					<div className="projects-editor-heading">
						<div>
							<h1 ref={editorHeading} tabIndex={-1}>
								{t("newProject")}
							</h1>
							<p>{t("createHint")}</p>
						</div>
					</div>
					{notice("editor")}
					<ProjectForm busy={busy} onSave={save} onCancel={closeEditor} />
				</section>
			</DashboardShell>
		);
	}

	return (
		<DashboardShell section="projects" organizationId={organizationId}>
			<header className="dashboard-page-header">
				<div>
					<p className="dashboard-eyebrow">{t("eyebrow")}</p>
					<h1>{t("title")}</h1>
					<p className="dashboard-description">{t("subtitle")}</p>
				</div>
				<Button ref={newProjectButton} disabled={busy} onClick={openEditor}>
					<span aria-hidden="true">＋</span> {t("newProject")}
				</Button>
			</header>
			<section className="projects-section" aria-label={t("title")}>
				<div className="project-list-toolbar pb-[22px]">
					<ProjectListSearch
						id="project-search"
						maxLength={120}
						aria-label={t("search")}
						value={searchDraft}
						placeholder={t("search")}
						onChange={(event) => setSearchDraft(event.target.value)}
					/>
					<div className="project-list-toolbar-options">
						<label
							className="project-list-checkbox"
							htmlFor="projects-include-archived"
						>
							<Checkbox
								id="projects-include-archived"
								checked={includeArchived}
								disabled={busy}
								onCheckedChange={(checked) =>
									setIncludeArchived(checked === true)
								}
							/>
							{t("showArchived")}
						</label>
					</div>
				</div>
				{notice("list")}
				{notice("listAction")}
				{loading && (
					<p className="projects-loading" role="status">
						{t("loading")}
					</p>
				)}
				{!loading && !feedback.list && projects.length === 0 && (
					<div className="dashboard-empty dashboard-empty-card">
						<h2>{search ? t("noResults") : t("emptyTitle")}</h2>
						<p>{search ? t("empty") : t("emptyHint")}</p>
						{nextCursor && <p>{t("continuationHint")}</p>}
						{search && (
							<Button
								className="dashboard-secondary"
								onClick={() => {
									setSearch("");
									setSearchDraft("");
								}}
							>
								{t("clearSearch")}
							</Button>
						)}
					</div>
				)}
				{projects.length > 0 && (
					<div
						className="project-list-heading projects-list-heading"
						aria-hidden="true"
					>
						<span>{t("project")}</span>
						<span>{t("primaryDomain")}</span>
						<span>{t("status")}</span>
						<span>{t("updated")}</span>
						<span />
					</div>
				)}
				<ul className="projects-list" aria-busy={loading}>
					{projects.map((project) => (
						<li key={project.id} className="project-list-row projects-item">
							<div className="projects-item-main">
								<div className="project-list-identity projects-item-identity">
									<span className="project-list-mark" aria-hidden="true">
										{project.name.charAt(0).toUpperCase()}
									</span>
									<div>
										<h2 className="project-list-title">
											<Link
												href={`/${locale}/organizations/${organizationId}/projects/${project.id}`}
											>
												{project.name}
											</Link>
										</h2>
										<p
											className={`projects-item-description${project.description.length > 160 ? " projects-description-preview" : ""}`}
										>
											{project.description || t("noDescription")}
										</p>
										{project.description.length > 160 && (
											<details className="projects-description-disclosure">
												<summary>{t("readDescription")}</summary>
												<p>{project.description}</p>
											</details>
										)}
									</div>
								</div>
								<span className="projects-domain">
									<span className="sr-only">{t("primaryDomain")}: </span>
									{project.primaryDomain ?? "—"}
								</span>
								<span
									className={`dashboard-badge projects-status projects-status-${project.status}`}
								>
									<span aria-hidden="true" />
									{t(project.status)}
								</span>
								<time
									className="project-list-updated projects-updated"
									dateTime={project.updatedAt}
								>
									{updatedDate(project.updatedAt)}
								</time>
								<div className="projects-item-actions">
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="ghost"
												size="icon"
												disabled={loading}
												className="[&_svg]:size-5"
												aria-label={t("projectActions", { name: project.name })}
											>
												<svg
													aria-hidden="true"
													viewBox="0 0 24 24"
													fill="currentColor"
												>
													<circle cx="5" cy="12" r="1.5" />
													<circle cx="12" cy="12" r="1.5" />
													<circle cx="19" cy="12" r="1.5" />
												</svg>
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align="end">
											<DropdownMenuItem
												className="gap-2"
												disabled={busy || project.status === "archived"}
												onSelect={() =>
													changeStatus(
														project,
														project.status === "inactive"
															? "active"
															: "inactive",
													)
												}
											>
												{project.status === "inactive" ? (
													<Power
														aria-hidden="true"
														className="size-4 shrink-0"
													/>
												) : (
													<PowerOff
														aria-hidden="true"
														className="size-4 shrink-0"
													/>
												)}
												{t(
													project.status === "inactive" ? "enable" : "disable",
												)}
											</DropdownMenuItem>
											<DropdownMenuItem
												className="gap-2"
												disabled={busy || project.status === "archived"}
												onSelect={() => changeStatus(project, "archived")}
											>
												<Archive
													aria-hidden="true"
													className="size-4 shrink-0"
												/>
												{t("archive")}
											</DropdownMenuItem>
											<DropdownMenuItem
												className="gap-2 text-destructive focus:text-destructive"
												disabled={busy}
												onSelect={() => {
													setFeedback((previous) => ({
														...previous,
														confirmation: undefined,
													}));
													setConfirmation({ project });
												}}
											>
												<Trash2
													aria-hidden="true"
													className="size-4 shrink-0"
												/>
												{t("delete")}
											</DropdownMenuItem>
										</DropdownMenuContent>
									</DropdownMenu>
								</div>
							</div>
							{notice(project.id)}
						</li>
					))}
				</ul>
				{nextCursor && (
					<div className="projects-pagination">
						<Button
							className="dashboard-secondary"
							disabled={busy || loading}
							onClick={() => void load(nextCursor)}
						>
							{t("next")}
						</Button>
						<p>{t("paginationHint")}</p>
					</div>
				)}
			</section>
			<Dialog
				open={Boolean(confirmation)}
				onOpenChange={(open) => {
					if (!open && !busyRef.current) setConfirmation(null);
				}}
			>
				<DialogContent
					className="projects-confirmation"
					showCloseButton={false}
					onInteractOutside={(event) => event.preventDefault()}
					onEscapeKeyDown={(event) => {
						if (busyRef.current) event.preventDefault();
					}}
				>
					{confirmation && (
						<>
							<DialogTitle>
								{t("deleteTitle", { name: confirmation.project.name })}
							</DialogTitle>
							<DialogDescription>{t("deleteHint")}</DialogDescription>
							{notice("confirmation")}
							<div className="projects-confirmation-actions">
								<Button
									className="dashboard-secondary"
									disabled={busy}
									onClick={() => setConfirmation(null)}
								>
									{t("cancel")}
								</Button>
								<Button
									className="dashboard-danger"
									disabled={busy}
									onClick={confirmAction}
								>
									{busy ? t("saving") : t("confirmDelete")}
								</Button>
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>
		</DashboardShell>
	);
}
