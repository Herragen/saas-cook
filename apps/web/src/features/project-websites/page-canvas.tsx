"use client";

import {
	pagePath,
	projectPageSave,
} from "@saas-cook/api-contracts/inputs/project-pages";
import { Badge, Button } from "@saas-cook/ui";
import { Info, Rocket } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
	type MouseEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	createProxyPreviewTransport,
	type VisualDXPBuilderApi,
} from "visual-dxp";
import { isWorkflow, type Workflow } from "visual-dxp/workflow";
import { api, previewBridgeAnchor, websiteError } from "./client";
import "../../components/breadcrumbs.css";
import "./page-canvas.css";

const VisualDXPBuilder = dynamic(
	() => import("visual-dxp").then(({ VisualDXPBuilder }) => VisualDXPBuilder),
	{ ssr: false },
);
const delay = 700;
type Props = { organizationId: string; projectId: string; pageId: string };
type Draft = Awaited<ReturnType<ReturnType<typeof api>["pages"]["get"]>>;
type Status = "saving" | "saved" | "unsaved";

function snapshot(workflow: Workflow) {
	const nodes = workflow.nodes.map(
		({ selected, dragging, resizing, measured, ...node }) => {
			const { status, ...data } = node.data;
			return { ...node, data };
		},
	);
	const edges = workflow.edges.map(({ selected, ...edge }) => edge);
	return JSON.stringify({ ...workflow, nodes, edges });
}

/** Fetch the server draft before mounting the browser-only Visual DXP canvas. */
export function PageCanvas(props: Props) {
	const t = useTranslations("ProjectWebsites");
	const locale = useLocale();
	const { organizationId, projectId, pageId } = props;
	const [draft, setDraft] = useState<
		Draft & { decoded: Workflow; projectName: string }
	>();
	const [error, setError] = useState<ReturnType<typeof websiteError>>();
	useEffect(() => {
		let active = true;
		const client = api();
		void Promise.all([
			client.pages.get({ organizationId, projectId, pageId }),
			client.projects.get({ organizationId, id: projectId }),
		])
			.then(([result, project]) => {
				if (!active) return;
				const decoded: unknown = JSON.parse(result.workflow);
				if (!result.primaryDomain || !isWorkflow(decoded)) setError("invalid");
				else setDraft({ ...result, decoded, projectName: project.name });
			})
			.catch((error) => {
				if (active) setError(websiteError(error));
			});
		return () => {
			active = false;
		};
	}, [organizationId, projectId, pageId]);
	const projectsHref = `/${locale}/organizations/${organizationId}/projects`;
	const base = `${projectsHref}/${projectId}`;
	return (
		<main className="project-canvas-shell">
			{draft?.primaryDomain ? (
				<Canvas
					{...props}
					initial={draft.decoded}
					draft={draft}
					hostname={draft.primaryDomain}
					base={base}
					projectsHref={projectsHref}
					projectName={draft.projectName}
				/>
			) : (
				<div className="project-canvas-toolbar">
					<Link className="underline" href={base}>
						{t("pages")}
					</Link>
					<p role={error ? "alert" : "status"}>{t(error ?? "loading")}</p>
				</div>
			)}
		</main>
	);
}

function Canvas({
	organizationId,
	projectId,
	pageId,
	draft,
	initial,
	hostname,
	base,
	projectsHref,
	projectName,
}: Props & {
	draft: Draft;
	initial: Workflow;
	hostname: string;
	base: string;
	projectsHref: string;
	projectName: string;
}) {
	const t = useTranslations("ProjectWebsites");
	const builder = useRef<VisualDXPBuilderApi | null>(null);
	const [builderReady, setBuilderReady] = useState(false);
	const [status, setStatus] = useState<Status>("saved");
	const [error, setError] = useState<ReturnType<typeof websiteError>>();
	const [publishing, setPublishing] = useState(false);
	const [page, setPage] = useState(draft);
	const version = useRef(draft.version);
	const lastSaved = useRef(snapshot(initial));
	const latest = useRef(lastSaved.current);
	const inFlight = useRef<Promise<void> | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const locked = useRef(false);
	const ready = useCallback((instance: VisualDXPBuilderApi | null) => {
		builder.current = instance;
		setBuilderReady(instance !== null);
	}, []);
	const origin = `https://${hostname}`;
	const pathLabel = t("path");
	const saveLabel = t("savePath");
	const pathHelp = t("pathHelp", { hostname });
	const invalidPath = t("invalidPath");
	const websitePath = useMemo(
		() => ({
			origin,
			readOnly: true,
			label: pathLabel,
			saveLabel,
			description: pathHelp,
			normalize(path: string) {
				const normalized = pagePath.safeParse(path);
				if (!normalized.success) throw new Error(invalidPath);
				return normalized.data;
			},
		}),
		[origin, pathLabel, saveLabel, pathHelp, invalidPath],
	);
	const previewTransport = useMemo(
		() =>
			createProxyPreviewTransport(
				`/api/preview/sessions/${organizationId}/${projectId}/${pageId}`,
				{
					directFirst: true,
					bridgeSetupHref: `${base}?tab=integration#${previewBridgeAnchor}`,
				},
			),
		[organizationId, projectId, pageId, base],
	);

	useEffect(() => {
		const warn = (event: BeforeUnloadEvent) => {
			if (latest.current !== lastSaved.current || inFlight.current)
				event.preventDefault();
		};
		window.addEventListener("beforeunload", warn);
		return () => {
			window.removeEventListener("beforeunload", warn);
			clearTimeout(timer.current);
		};
	}, []);

	async function flush() {
		clearTimeout(timer.current);
		while (inFlight.current || latest.current !== lastSaved.current) {
			if (inFlight.current) {
				await inFlight.current;
				continue;
			}
			const body = latest.current;
			const workflow: Workflow = JSON.parse(body);
			const input = projectPageSave.safeParse({
				projectId,
				pageId,
				version: version.current,
				path: new URL(workflow.websiteUrl).pathname,
				workflow: body,
			});
			if (!input.success) throw { code: "UNPROCESSABLE_CONTENT" };
			setStatus("saving");
			const request = api()
				.pages.save({ organizationId, ...input.data })
				.then((result) => {
					version.current = result.version;
					lastSaved.current = body;
					setPage((current) => ({ ...current, ...result }));
				});
			inFlight.current = request;
			try {
				await request;
			} finally {
				inFlight.current = null;
			}
		}
		setStatus("saved");
	}

	async function save() {
		if (locked.current) return;
		setError(undefined);
		try {
			await flush();
		} catch (failure) {
			setStatus("unsaved");
			setError(websiteError(failure));
		}
	}

	function changed(workflow: Workflow) {
		const current = snapshot(workflow);
		if (current === latest.current) return;
		latest.current = current;
		if (locked.current) return;
		clearTimeout(timer.current);
		setStatus(
			current === lastSaved.current && !inFlight.current ? "saved" : "unsaved",
		);
		timer.current = setTimeout(() => void save(), delay);
	}

	async function publish() {
		if (locked.current) return;
		locked.current = true;
		setPublishing(true);
		setError(undefined);
		try {
			const workflow = builder.current?.getWorkflow();
			if (workflow) latest.current = snapshot(workflow);
			await flush();
			const result = await api().pages.publish({
				organizationId,
				projectId,
				pageId,
				version: version.current,
			});
			version.current = result.version;
			setPage((current) => ({ ...current, ...result }));
		} catch (failure) {
			setError(websiteError(failure));
			if (latest.current !== lastSaved.current) setStatus("unsaved");
		} finally {
			locked.current = false;
			setPublishing(false);
		}
	}

	function confirmNavigation(event: MouseEvent<HTMLAnchorElement>) {
		if (
			(latest.current !== lastSaved.current || inFlight.current) &&
			!window.confirm(t("confirmLeave"))
		)
			event.preventDefault();
	}

	function downloadDraft() {
		const body = builder.current
			? snapshot(builder.current.getWorkflow())
			: latest.current;
		const object = URL.createObjectURL(
			new Blob([body], { type: "application/json" }),
		);
		const download = document.createElement("a");
		download.href = object;
		download.download = "visual-dxp-draft.json";
		download.click();
		setTimeout(() => URL.revokeObjectURL(object), 1000);
	}

	return (
		<>
			<header className="project-canvas-toolbar">
				<nav aria-label={t("breadcrumb")} className="breadcrumbs">
					<Link
						className="breadcrumbs-link"
						href={projectsHref}
						onClick={confirmNavigation}
					>
						{t("projects")}
					</Link>
					<span className="breadcrumbs-separator" aria-hidden="true">
						/
					</span>
					<Link
						className="breadcrumbs-link"
						href={base}
						onClick={confirmNavigation}
					>
						{projectName}
					</Link>
					<span className="breadcrumbs-separator" aria-hidden="true">
						/
					</span>
					<h1 className="breadcrumbs-current font-mono" aria-current="page">
						{page.path}
					</h1>
				</nav>
				<span>
					{page.status === "archived" ? (
						t("pageArchived")
					) : page.status === "inactive" ? (
						t("pageInactive")
					) : page.publishedPath ? (
						<Badge variant="success">{t("pagePublished")}</Badge>
					) : (
						<Badge>{t("draft")}</Badge>
					)}
				</span>
				{page.hasUnpublishedChanges && (
					<Badge variant="warning">
						<Info aria-hidden="true" className="size-3 shrink-0" />
						{t("unpublishedChanges")}
					</Badge>
				)}
				<span role="status" className="project-canvas-status">
					{t(publishing ? "saving" : status)}
				</span>
				{status === "unsaved" && error && (
					<Button
						type="button"
						variant="secondary"
						disabled={publishing}
						onClick={save}
					>
						{t("retry")}
					</Button>
				)}
				<Button
					type="button"
					variant="secondary"
					disabled={!builderReady || publishing}
					onClick={() => builder.current?.testWorkflow()}
				>
					{t("testWorkflow")}
				</Button>
				<Button
					type="button"
					disabled={publishing}
					className="gap-2"
					onClick={() => void publish()}
				>
					<Rocket aria-hidden="true" className="size-4" />
					{t("publish")}
				</Button>
			</header>
			{error && (
				<div className="project-canvas-toolbar" role="alert">
					<span className="text-destructive">{t(error)}</span>
					{status === "unsaved" && (
						<Button type="button" variant="secondary" onClick={downloadDraft}>
							{t("download")}
						</Button>
					)}
				</div>
			)}
			<p className="project-canvas-disclosure">{t("publishHelp")}</p>
			<div className="project-canvas-frame" inert={publishing}>
				<VisualDXPBuilder
					className="dxp-theme-layerz"
					initialWorkflow={initial}
					onChange={changed}
					onReady={ready}
					websitePath={websitePath}
					previewTransport={previewTransport}
				/>
			</div>
		</>
	);
}
