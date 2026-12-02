import { randomUUID } from "node:crypto";
import {
	projectPageCreate,
	projectPageManage,
	projectPageReference,
	projectPageSave,
	type projectPageStatus,
	projectPageVersion,
} from "@saas-cook/api-contracts/inputs/project-pages";
import type { PoolClient } from "pg";
import {
	createEmptyWorkflow,
	isWorkflow,
	runtimeDefinition,
	validateWorkflow,
} from "visual-dxp/workflow";
import type { input as ZodInput, output as ZodOutput } from "zod";
import {
	parseResourceInput,
	type ResourceActor,
	ResourceError,
} from "./resources";

interface PageRow {
	id: string;
	draft_path: string;
	draft: unknown;
	live_path: string | null;
	is_published: boolean;
	status: ZodOutput<typeof projectPageStatus>;
	include_subpages: boolean;
	has_unpublished_changes: boolean;
	version: number;
	updated_at: Date;
}

type Transaction = <T>(
	actor: ResourceActor,
	org: string,
	projectId: string,
	mode: "read" | "write" | "cleanup" | "create",
	work: (client: PoolClient, primaryDomain: string | null) => Promise<T>,
) => Promise<T>;

type Receipts = {
	read: (
		client: PoolClient,
		actor: ResourceActor,
		org: string,
		operation: string,
		key: string,
		input: unknown,
	) => Promise<{ id?: string; inputHash: string }>;
	record: (
		client: PoolClient,
		actor: ResourceActor,
		org: string,
		operation: string,
		key: string,
		inputHash: string,
		id: string,
	) => Promise<void>;
};

type Audit = (
	client: PoolClient,
	actor: ResourceActor,
	org: string,
	action: string,
	target: string,
	changes: Record<string, unknown>,
) => Promise<void>;

const summaryColumns = `id,draft_path,live_path,live IS NOT NULL AS is_published,
	status,include_subpages,version,updated_at,
	live IS NOT NULL AND (draft_changed_after_publish OR draft_path IS DISTINCT FROM live_path) AS has_unpublished_changes`;

// Website targeting is managed separately from the draft graph.
function draftDigest(source: "draft" | "$5::jsonb") {
	return `sha256(convert_to((${source} - 'websiteUrl' - 'includeSubpages')::text, 'UTF8'))`;
}

const lifecycle = {
	archive: { from: ["active", "inactive"], to: "archived" },
	restore: { from: ["archived"], to: "inactive" },
	activate: { from: ["inactive"], to: "active" },
	disable: { from: ["active"], to: "inactive" },
} as const satisfies Record<
	string,
	{
		from: readonly PageRow["status"][];
		to: PageRow["status"];
	}
>;

const pageSummary = (row: Omit<PageRow, "draft">) => ({
	id: row.id,
	path: row.draft_path,
	publishedPath: row.is_published ? row.live_path : null,
	status: row.status,
	includeSubpages: row.include_subpages,
	hasUnpublishedChanges: row.has_unpublished_changes,
	version: row.version,
	updatedAt: row.updated_at.toISOString(),
});

function targetUrl(host: string, path: string) {
	return `https://${host}${path}`;
}
function draftWorkflow(row: PageRow, primaryDomain: string | null) {
	if (!primaryDomain || !isWorkflow(row.draft))
		throw new ResourceError("INVALID");
	return {
		...row.draft,
		websiteUrl: targetUrl(primaryDomain, row.draft_path),
		includeSubpages: false,
	};
}
async function getPage(
	c: PoolClient,
	org: string,
	projectId: string,
	id: string,
	lock = false,
) {
	const row = (
		await c.query<PageRow>(
			`SELECT ${summaryColumns},draft FROM tenancy.project_pages
		WHERE organization_id=$1 AND project_id=$2 AND id=$3 ${lock ? "FOR UPDATE" : ""}`,
			[org, projectId, id],
		)
	).rows[0];
	if (!row) throw new ResourceError("NOT_FOUND");
	return row;
}
async function claimPath(
	c: PoolClient,
	org: string,
	projectId: string,
	pageId: string,
	path: string,
) {
	await c.query(
		"INSERT INTO tenancy.project_page_paths(organization_id,project_id,page_id,path) VALUES($1,$2,$3,$4)",
		[org, projectId, pageId, path],
	);
}
async function releaseUnusedPaths(
	c: PoolClient,
	org: string,
	projectId: string,
	row: PageRow,
) {
	await c.query(
		"DELETE FROM tenancy.project_page_paths WHERE organization_id=$1 AND project_id=$2 AND page_id=$3 AND path<>$4 AND path IS DISTINCT FROM $5",
		[org, projectId, row.id, row.draft_path, row.live_path],
	);
}

/**
 * Build Page operations using the parent Project transaction and audit boundaries.
 * @param transaction - Authorizes the current Project and holds tenant lifecycle fences.
 * @param receipts - Reads and records scoped creation replays in that transaction.
 * @param audit - Records the Page change without copying workflow content to events.
 * @returns Page operations that fail on invalid input, missing access or stale versions.
 */
export function createProjectPages(
	transaction: Transaction,
	receipts: Receipts,
	audit: Audit,
) {
	async function change(
		a: ResourceActor,
		org: string,
		input: ZodInput<typeof projectPageVersion>,
		action: "publish" | "unpublish" | "delete",
	) {
		const { projectId, pageId, version } = parseResourceInput(
			projectPageVersion,
			input,
		);
		return transaction(
			a,
			org,
			projectId,
			action === "publish" ? "write" : "cleanup",
			async (c, domain) => {
				const row = await getPage(c, org, projectId, pageId, true);
				if (row.version !== version) throw new ResourceError("CONFLICT");
				if (action === "delete") {
					await c.query(
						"DELETE FROM tenancy.project_pages WHERE organization_id=$1 AND project_id=$2 AND id=$3",
						[org, projectId, pageId],
					);
					await audit(c, a, org, "page.deleted", pageId, {
						projectId,
						version,
					});
					return pageSummary(row);
				}
				let live = null;
				if (action === "publish") {
					const workflow = draftWorkflow(row, domain);
					if (validateWorkflow(workflow).length)
						throw new ResourceError("INVALID");
					live = JSON.stringify(
						runtimeDefinition(workflow, workflow.websiteUrl),
					);
				}
				const updated = (
					await c.query<PageRow>(
						`UPDATE tenancy.project_pages SET live_path=$4,live=$5,
						published_draft_digest=CASE WHEN $5::jsonb IS NOT NULL THEN ${draftDigest("draft")} END,
						draft_changed_after_publish=false,
						version=version+1,updated_at=clock_timestamp()
				 WHERE organization_id=$1 AND project_id=$2 AND id=$3 RETURNING ${summaryColumns}`,
						[
							org,
							projectId,
							pageId,
							action === "publish" ? row.draft_path : row.live_path,
							live,
						],
					)
				).rows[0];
				await releaseUnusedPaths(c, org, projectId, updated);
				await audit(
					c,
					a,
					org,
					action === "publish" ? "page.published" : "page.unpublished",
					pageId,
					{ projectId, version: updated.version },
				);
				return pageSummary(updated);
			},
		);
	}
	return {
		async list(
			a: ResourceActor,
			org: string,
			projectId: string,
			after: string | null,
			search?: string,
			includeArchived = false,
		) {
			return transaction(
				a,
				org,
				projectId,
				"read",
				async (c, primaryDomain) => {
					const pattern = search
						? `%${search.replace(/[\\%_]/g, "\\$&")}%`
						: null;
					const rows = (
						await c.query<Omit<PageRow, "draft">>(
							`SELECT ${summaryColumns} FROM tenancy.project_pages
					 WHERE organization_id=$1 AND project_id=$2 AND ($3::uuid IS NULL OR id>$3)
					 AND ($4::text IS NULL OR draft_path ILIKE $4 OR (live IS NOT NULL AND live_path ILIKE $4))
					 AND ($5 OR status<>'archived')
					 ORDER BY id LIMIT 51`,
							[org, projectId, after, pattern, includeArchived],
						)
					).rows;
					return {
						primaryDomain,
						items: rows.slice(0, 50).map(pageSummary),
						nextId: rows.length > 50 ? rows[49].id : null,
					};
				},
			);
		},
		async get(
			a: ResourceActor,
			org: string,
			input: ZodInput<typeof projectPageReference>,
		) {
			const { projectId, pageId } = parseResourceInput(
				projectPageReference,
				input,
			);
			return transaction(
				a,
				org,
				projectId,
				"read",
				async (c, primaryDomain) => {
					const row = await getPage(c, org, projectId, pageId);
					return {
						...pageSummary(row),
						primaryDomain,
						workflow: JSON.stringify(draftWorkflow(row, primaryDomain)),
					};
				},
			);
		},
		async create(
			a: ResourceActor,
			org: string,
			input: ZodInput<typeof projectPageCreate>,
		) {
			const {
				projectId,
				path,
				includeSubpages = false,
				operationKey,
			} = parseResourceInput(projectPageCreate, input);
			return transaction(a, org, projectId, "create", async (c, domain) => {
				if (!domain) throw new ResourceError("INVALID");
				const replay = await receipts.read(
					c,
					a,
					org,
					"page.create",
					operationKey,
					{
						projectId,
						path,
						// Preserve receipts from before exact-path coverage became an explicit choice.
						...(includeSubpages ? { includeSubpages } : {}),
					},
				);
				if (replay.id)
					return pageSummary(await getPage(c, org, projectId, replay.id));
				const id = randomUUID();
				const draft = {
					...createEmptyWorkflow(),
					websiteUrl: targetUrl(domain, path),
					includeSubpages: false,
				};
				const {
					rows: [created],
				} = await c.query<PageRow>(
					`INSERT INTO tenancy.project_pages(id,organization_id,project_id,draft_path,draft,include_subpages)
					VALUES($1,$2,$3,$4,$5,$6) RETURNING ${summaryColumns}`,
					[id, org, projectId, path, JSON.stringify(draft), includeSubpages],
				);
				await claimPath(c, org, projectId, id, path);
				await receipts.record(
					c,
					a,
					org,
					"page.create",
					operationKey,
					replay.inputHash,
					id,
				);
				await audit(c, a, org, "page.created", id, { projectId, version: 1 });
				return pageSummary(created);
			});
		},
		async save(
			a: ResourceActor,
			org: string,
			input: ZodInput<typeof projectPageSave>,
		) {
			const {
				projectId,
				pageId,
				path,
				version,
				workflow: payload,
			} = parseResourceInput(projectPageSave, input);
			let workflow: unknown;
			try {
				workflow = JSON.parse(payload);
			} catch {
				throw new ResourceError("INVALID");
			}
			if (
				Buffer.byteLength(payload) > 512 * 1024 ||
				!isWorkflow(workflow) ||
				workflow.includeSubpages
			)
				throw new ResourceError("INVALID");
			return transaction(a, org, projectId, "write", async (c, domain) => {
				const row = await getPage(c, org, projectId, pageId, true);
				if (row.version !== version) throw new ResourceError("CONFLICT");
				if (!domain || workflow.websiteUrl !== targetUrl(domain, path))
					throw new ResourceError("INVALID");
				if (path !== row.draft_path && path !== row.live_path)
					await claimPath(c, org, projectId, pageId, path);
				const updated = (
					await c.query<PageRow>(
						`UPDATE tenancy.project_pages SET draft_path=$4,draft=$5,
							draft_changed_after_publish=live IS NOT NULL AND published_draft_digest IS DISTINCT FROM ${draftDigest("$5::jsonb")},
							version=version+1,updated_at=clock_timestamp()
						WHERE organization_id=$1 AND project_id=$2 AND id=$3 RETURNING ${summaryColumns}`,
						[org, projectId, pageId, path, payload],
					)
				).rows[0];
				await releaseUnusedPaths(c, org, projectId, updated);
				await audit(c, a, org, "page.draft_saved", pageId, {
					projectId,
					version: updated.version,
				});
				return pageSummary(updated);
			});
		},
		/**
		 * Apply a versioned Page command within the authorized Project transaction.
		 * Renaming reserves the new draft path and preserves any live publication.
		 * Lifecycle and coverage actions preserve the saved workflow and path claims.
		 */
		async manage(
			a: ResourceActor,
			org: string,
			input: ZodInput<typeof projectPageManage>,
		) {
			const { projectId, pageId, version, command } = parseResourceInput(
				projectPageManage,
				input,
			);
			const { action } = command;
			const cleanup =
				action === "archive" ||
				action === "disable" ||
				(action === "subpages" && !command.enabled);
			return transaction(
				a,
				org,
				projectId,
				cleanup ? "cleanup" : "write",
				async (c) => {
					const row = await getPage(c, org, projectId, pageId, true);
					if (row.version !== version) throw new ResourceError("CONFLICT");

					let status = row.status;
					let path = row.draft_path;
					let includeSubpages = row.include_subpages;
					if (action === "rename") {
						path = command.path;
						if (path === row.draft_path) return pageSummary(row);
						if (path !== row.live_path)
							await claimPath(c, org, projectId, pageId, path);
					} else if (action === "subpages") {
						includeSubpages = command.enabled;
						if (includeSubpages === row.include_subpages)
							return pageSummary(row);
					} else {
						const transition = lifecycle[action];
						if (!transition.from.some((source) => source === row.status))
							throw new ResourceError("CONFLICT");
						status = transition.to;
					}

					const updated = (
						await c.query<PageRow>(
							`UPDATE tenancy.project_pages
						SET draft_path=$4,status=$5,include_subpages=$6,version=version+1,updated_at=clock_timestamp()
						WHERE organization_id=$1 AND project_id=$2 AND id=$3 RETURNING ${summaryColumns}`,
							[org, projectId, pageId, path, status, includeSubpages],
						)
					).rows[0];
					if (action === "rename")
						await releaseUnusedPaths(c, org, projectId, updated);
					await audit(c, a, org, `page.${action}`, pageId, {
						projectId,
						version: updated.version,
						...(action === "subpages" ? { includeSubpages } : {}),
					});
					return pageSummary(updated);
				},
			);
		},
		publish: (
			a: ResourceActor,
			org: string,
			input: ZodInput<typeof projectPageVersion>,
		) => change(a, org, input, "publish"),
		unpublish: (
			a: ResourceActor,
			org: string,
			input: ZodInput<typeof projectPageVersion>,
		) => change(a, org, input, "unpublish"),
		delete: (
			a: ResourceActor,
			org: string,
			input: ZodInput<typeof projectPageVersion>,
		) => change(a, org, input, "delete"),
	};
}
