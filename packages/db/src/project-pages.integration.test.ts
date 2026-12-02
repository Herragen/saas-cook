import { randomUUID } from "node:crypto";
import type { Workflow } from "visual-dxp/workflow";
import { expect, it } from "vitest";
import { resourceFixture } from "../../../scripts/phase3/fixture";

it("releases both hostnames on soft delete and reclaims them atomically on restore", async () => {
	const fixture = await resourceFixture({ backend: "rbac" });
	try {
		const { resources } = fixture;
		const owner = await fixture.user();
		const { id: org } = await fixture.organization(owner);
		const original = await resources.createProject(owner, org, {
			name: "Original store",
			slug: "original",
			primaryDomain: "original.example.test",
			additionalDomains: ["shop.example.test"],
			operationKey: randomUUID(),
		});
		const deleted = await resources.deleteProject(owner, org, {
			id: original.id,
			version: original.version,
			operationKey: randomUUID(),
		});
		const replacement = await resources.createProject(owner, org, {
			name: "Replacement store",
			slug: "replacement",
			primaryDomain: "shop.example.test",
			additionalDomains: ["original.example.test"],
			operationKey: randomUUID(),
		});
		const restore = {
			id: original.id,
			version: deleted.version,
			operationKey: randomUUID(),
		};
		await expect(
			resources.restoreProject(owner, org, restore),
		).rejects.toMatchObject({ code: "CONFLICT" });
		await resources.updateProjectDomains(owner, org, {
			id: replacement.id,
			version: replacement.version,
			primaryDomain: "replacement.example.test",
		});
		await expect(
			resources.restoreProject(owner, org, restore),
		).resolves.toMatchObject({ deletedAt: null });
		await expect(
			resources.getProjectDomains(owner, org, original.id),
		).resolves.toMatchObject({
			primaryDomain: "original.example.test",
			additionalDomains: ["shop.example.test"],
		});
	} finally {
		await fixture.cleanup();
	}
});

it.each(["rbac", "openfga"] as const)(
	"reserves canonical hostnames and draft/live paths with %s",
	async (backend) => {
		const fixture = await resourceFixture({ backend });
		try {
			const { resources, web } = fixture;
			const owner = await fixture.user();
			const editor = await fixture.user();
			const { id: org } = await fixture.organization(owner);
			const { id: other } = await fixture.organization(owner);
			const editorId = await fixture.member(owner, org, editor);
			const project = await resources.createProject(owner, org, {
				name: "Store",
				slug: "store",
				primaryDomain: " EXAMPLE.com. ",
				additionalDomains: ["Shop.Example.com"],
				operationKey: randomUUID(),
			});
			expect(project.primaryDomain).toBe("example.com");
			const competingProjects = await Promise.allSettled(
				["first", "second"].map((slug) =>
					resources.createProject(owner, org, {
						name: slug,
						slug,
						primaryDomain: "promotion.example.com",
						operationKey: randomUUID(),
					}),
				),
			);
			expect(
				competingProjects.filter((result) => result.status === "fulfilled"),
			).toHaveLength(1);
			expect(
				competingProjects.find((result) => result.status === "rejected"),
			).toMatchObject({ reason: { code: "CONFLICT" } });
			await expect(
				resources.createProject(owner, org, {
					name: "Duplicate",
					slug: "duplicate",
					primaryDomain: "shop.example.com",
					operationKey: randomUUID(),
				}),
			).rejects.toMatchObject({ code: "CONFLICT" });
			const another = await resources.createProject(owner, other, {
				name: "Another store",
				slug: "store",
				primaryDomain: "example.com",
				operationKey: randomUUID(),
			});
			expect(another.id).not.toBe(project.id);
			await resources.grant(owner, org, {
				resourceId: project.id,
				subject: { kind: "membership", id: editorId },
				relation: "editor",
				operationKey: randomUUID(),
			});
			await expect(
				resources.updateProjectDomains(editor, org, {
					id: project.id,
					version: project.version,
					primaryDomain: "example.com",
				}),
			).rejects.toThrow();

			const create = (path: string) =>
				resources.pages.create(editor, org, {
					projectId: project.id,
					path,
					operationKey: randomUUID(),
				});
			const [first, second] = await Promise.allSettled([
				create("products/"),
				create("/products?campaign=spring#details"),
			]);
			const winner = first.status === "fulfilled" ? first : second;
			expect(winner.status).toBe("fulfilled");
			if (winner.status !== "fulfilled") throw new Error("No Page created");
			expect(first.status === "rejected" ? first : second).toMatchObject({
				reason: { code: "CONFLICT" },
			});
			const page = winner.value;
			await create("/Products");
			const rootInput = {
				projectId: project.id,
				operationKey: randomUUID(),
			};
			const root = await resources.pages.create(editor, org, rootInput);
			expect(root).toMatchObject({ path: "/", includeSubpages: false });
			await expect(
				resources.pages.create(editor, org, {
					...rootInput,
					includeSubpages: false,
				}),
			).resolves.toEqual(root);
			await expect(
				resources.pages.create(editor, org, {
					...rootInput,
					includeSubpages: true,
				}),
			).rejects.toMatchObject({ code: "CONFLICT" });
			const subtreeInput = {
				projectId: project.id,
				path: "/section",
				includeSubpages: true,
				operationKey: randomUUID(),
			};
			const subtree = await resources.pages.create(editor, org, subtreeInput);
			expect(subtree).toMatchObject({
				path: "/section",
				includeSubpages: true,
				publishedPath: null,
			});
			await expect(
				resources.pages.create(editor, org, subtreeInput),
			).resolves.toEqual(subtree);
			await expect(
				resources.pages.get(editor, org, {
					projectId: project.id,
					pageId: subtree.id,
				}),
			).resolves.toMatchObject({ includeSubpages: true });
			const search = await resources.pages.list(editor, org, {
				projectId: project.id,
				search: "PRODUCTS",
			});
			expect(search.items.map(({ path }) => path).sort()).toEqual([
				"/Products",
				"/products",
			]);
			await expect(
				resources.pages.list(editor, org, {
					projectId: project.id,
					search: "%",
				}),
			).resolves.toMatchObject({ items: [] });
			const ref = { projectId: project.id, pageId: page.id };
			await expect(resources.pages.get(owner, other, ref)).rejects.toThrow();
			const delivery = async (host: string, path: string) =>
				(
					await web.query(
						"SELECT workflow FROM tenancy.website_delivery($1,$2,$3)",
						[project.id, host, path],
					)
				).rows[0];
			expect(await delivery("shop.example.com", "/products")).toEqual({
				workflow: null,
			});
			const graph = JSON.parse(
				(await resources.pages.get(editor, org, ref)).workflow,
			);
			const workflow: Workflow = {
				...graph,
				name: "Published draft",
				nodes: [
					{
						id: "load",
						type: "workflow",
						position: { x: 0, y: 0 },
						data: {
							kind: "trigger",
							label: "Load",
							config: { event: "page-load" },
						},
					},
					{
						id: "headline",
						type: "workflow",
						position: { x: 300, y: 0 },
						data: {
							kind: "dom",
							label: "Headline",
							config: {
								selector: "h1",
								action: "text",
								value: "Live headline",
							},
						},
					},
				],
				edges: [{ id: "edge", source: "load", target: "headline" }],
			};
			await expect(
				resources.pages.save(editor, org, {
					...ref,
					version: page.version,
					path: page.path,
					workflow: JSON.stringify({
						...workflow,
						websiteUrl: "https://unconfigured.example.com/products",
					}),
				}),
			).rejects.toMatchObject({ code: "INVALID" });
			const saved = await resources.pages.save(editor, org, {
				...ref,
				version: page.version,
				path: page.path,
				workflow: JSON.stringify(workflow),
			});
			await expect(
				resources.pages.save(editor, org, {
					...ref,
					version: page.version,
					path: page.path,
					workflow: JSON.stringify(workflow),
				}),
			).rejects.toMatchObject({ code: "CONFLICT" });
			expect(await delivery("example.com", "/products")).toEqual({
				workflow: null,
			});
			const live = await resources.pages.publish(editor, org, {
				...ref,
				version: saved.version,
			});
			expect(live.hasUnpublishedChanges).toBe(false);
			const changed = await resources.pages.save(editor, org, {
				...ref,
				version: live.version,
				path: page.path,
				workflow: JSON.stringify({
					...workflow,
					nodes: workflow.nodes.map((node) => ({
						...node,
						position: { ...node.position, y: 20 },
					})),
				}),
			});
			expect(changed).toMatchObject({
				path: "/products",
				publishedPath: "/products",
				hasUnpublishedChanges: true,
			});
			await expect(
				resources.pages.list(editor, org, {
					projectId: project.id,
				}),
			).resolves.toMatchObject({
				items: expect.arrayContaining([
					expect.objectContaining({
						id: page.id,
						hasUnpublishedChanges: true,
					}),
				]),
			});
			const restoredDraft = await resources.pages.save(editor, org, {
				...ref,
				version: changed.version,
				path: page.path,
				workflow: JSON.stringify(workflow),
			});
			expect(restoredDraft.hasUnpublishedChanges).toBe(false);
			expect(await delivery("shop.example.com", "/products")).toMatchObject({
				workflow: { name: "Published draft" },
			});
			expect(
				await delivery("unconfigured.example.com", "/products"),
			).toBeUndefined();
			const inactive = await resources.updateProject(owner, org, {
				id: project.id,
				version: project.version,
				status: "inactive",
			});
			expect(inactive.status).toBe("inactive");
			expect(await delivery("example.com", "/products")).toEqual({
				workflow: null,
			});
			await expect(
				resources.pages.get(editor, org, ref),
			).resolves.toMatchObject({
				publishedPath: "/products",
			});
			const archived = await resources.updateProject(owner, org, {
				id: project.id,
				version: inactive.version,
				status: "archived",
			});
			expect(await delivery("example.com", "/products")).toEqual({
				workflow: null,
			});
			await expect(
				resources.listProjects(owner, org, {
					search: "Store",
					includeArchived: false,
				}),
			).resolves.toMatchObject({ items: [] });
			await expect(
				resources.listProjects(owner, org, {
					search: "Store",
					includeArchived: true,
				}),
			).resolves.toMatchObject({
				items: [{ id: project.id, status: "archived" }],
			});
			const active = await resources.updateProject(owner, org, {
				id: project.id,
				version: archived.version,
				status: "active",
			});
			expect(await delivery("example.com", "/products")).toMatchObject({
				workflow: { name: "Published draft" },
			});
			const manage = (
				version: number,
				command: Parameters<typeof resources.pages.manage>[2]["command"],
			) => resources.pages.manage(editor, org, { ...ref, version, command });
			const scope = await manage(restoredDraft.version, {
				action: "subpages",
				enabled: true,
			});
			expect(scope).toMatchObject({
				includeSubpages: true,
				hasUnpublishedChanges: false,
			});
			await expect(
				manage(restoredDraft.version, { action: "disable" }),
			).rejects.toMatchObject({
				code: "CONFLICT",
			});
			const viewer = await fixture.user();
			const viewerId = await fixture.member(owner, org, viewer);
			await resources.grant(owner, org, {
				resourceId: project.id,
				subject: { kind: "membership", id: viewerId },
				relation: "viewer",
				operationKey: randomUUID(),
			});
			await expect(
				resources.pages.get(viewer, org, ref),
			).resolves.toMatchObject({
				id: page.id,
			});
			await expect(
				resources.pages.manage(viewer, org, {
					...ref,
					version: scope.version,
					command: { action: "disable" },
				}),
			).rejects.toThrow();
			await expect(
				resources.pages.manage(owner, other, {
					...ref,
					version: scope.version,
					command: { action: "archive" },
				}),
			).rejects.toThrow();
			expect(
				await delivery("example.com", "/products/shoes/sale"),
			).toMatchObject({
				workflow: { name: "Published draft" },
			});
			expect(await delivery("example.com", "/products-other")).toEqual({
				workflow: null,
			});
			const child = await create("/products/shoes");
			const childRef = { projectId: project.id, pageId: child.id };
			const savedChild = await resources.pages.save(editor, org, {
				...childRef,
				version: child.version,
				path: child.path,
				workflow: JSON.stringify({
					...workflow,
					name: "Child workflow",
					websiteUrl: "https://example.com/products/shoes",
				}),
			});
			const childLive = await resources.pages.publish(editor, org, {
				...childRef,
				version: savedChild.version,
			});
			expect(await delivery("example.com", child.path)).toMatchObject({
				workflow: { name: "Child workflow" },
			});
			const disabledChild = await resources.pages.manage(editor, org, {
				...childRef,
				version: childLive.version,
				command: { action: "disable" },
			});
			expect(await delivery("example.com", child.path)).toEqual({
				workflow: null,
			});
			await resources.pages.delete(editor, org, {
				...childRef,
				version: disabledChild.version,
			});

			const disabledPage = await manage(scope.version, { action: "disable" });
			expect(disabledPage).toMatchObject({
				status: "inactive",
				publishedPath: "/products",
			});
			expect(await delivery("example.com", "/products/specs")).toEqual({
				workflow: null,
			});
			const archivedPage = await manage(disabledPage.version, {
				action: "archive",
			});
			await expect(
				resources.pages.list(editor, org, {
					projectId: project.id,
					search: "/products",
				}),
			).resolves.toMatchObject({ items: [{ path: "/Products" }] });
			const archivedList = await resources.pages.list(editor, org, {
				projectId: project.id,
				search: "/products",
				includeArchived: true,
			});
			expect(archivedList.items).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ id: page.id, status: "archived" }),
				]),
			);
			const restoredPage = await manage(archivedPage.version, {
				action: "restore",
			});
			expect(restoredPage.status).toBe("inactive");
			const activePage = await manage(restoredPage.version, {
				action: "activate",
			});
			expect(await delivery("example.com", "/products/specs")).toMatchObject({
				workflow: { name: "Published draft" },
			});
			const exact = await manage(activePage.version, {
				action: "subpages",
				enabled: false,
			});
			expect(await delivery("example.com", "/products/specs")).toEqual({
				workflow: null,
			});
			await expect(
				manage(exact.version, { action: "rename", path: "/" }),
			).rejects.toMatchObject({ code: "CONFLICT" });
			const renamed = await manage(exact.version, {
				action: "rename",
				path: "new/",
			});
			expect(renamed).toMatchObject({
				path: "/new",
				publishedPath: "/products",
				hasUnpublishedChanges: true,
			});
			const renamedWorkflow = JSON.parse(
				(await resources.pages.get(editor, org, ref)).workflow,
			);
			expect(renamedWorkflow).toMatchObject({
				name: "Published draft",
				websiteUrl: "https://example.com/new",
			});
			const moved = await resources.pages.save(editor, org, {
				...ref,
				version: renamed.version,
				path: "/new/",
				workflow: JSON.stringify({
					...workflow,
					name: "Moved draft",
					websiteUrl: "https://example.com/new",
				}),
			});
			expect(moved.publishedPath).toBe("/products");
			expect(await delivery("example.com", "/new")).toEqual({ workflow: null });
			expect(await delivery("example.com", "/products")).toMatchObject({
				workflow: { name: "Published draft" },
			});
			await expect(create("/products")).rejects.toMatchObject({
				code: "CONFLICT",
			});
			await expect(create("/new?query")).rejects.toMatchObject({
				code: "CONFLICT",
			});
			const offline = await resources.pages.unpublish(editor, org, {
				...ref,
				version: moved.version,
			});
			expect(offline).toMatchObject({
				path: "/new",
				publishedPath: null,
				hasUnpublishedChanges: false,
			});
			expect(await delivery("example.com", "/products")).toEqual({
				workflow: null,
			});
			await expect(create("/products")).rejects.toMatchObject({
				code: "CONFLICT",
			});
			const republished = await resources.pages.publish(editor, org, {
				...ref,
				version: offline.version,
			});
			expect(republished).toMatchObject({
				publishedPath: "/new",
				hasUnpublishedChanges: false,
			});
			await create("/products");
			await expect(
				resources.updateProjectDomains(owner, org, {
					id: project.id,
					version: active.version,
					name: "This claim must roll back",
					primaryDomain: "promotion.example.com",
				}),
			).rejects.toMatchObject({ code: "CONFLICT" });
			await expect(
				resources.getProject(owner, org, { id: project.id }),
			).resolves.toMatchObject({ name: "Store", version: active.version });
			const settings = await resources.updateProjectDomains(owner, org, {
				id: project.id,
				version: active.version,
				name: "Updated store",
				description: "Website settings saved together",
				primaryDomain: "store.example.com",
			});
			expect(settings).toMatchObject({
				name: "Updated store",
				description: "Website settings saved together",
				primaryDomain: "store.example.com",
				additionalDomains: [],
				version: active.version + 1,
			});
			expect(await delivery("shop.example.com", "/new")).toBeUndefined();
			expect(await delivery("example.com", "/new")).toBeUndefined();
			expect(await delivery("store.example.com", "/new")).toMatchObject({
				workflow: { name: "Moved draft" },
			});
			await resources.pages.delete(editor, org, {
				...ref,
				version: republished.version,
			});
			await create("/new");
			expect(
				(await web.query("SELECT * FROM tenancy.project_pages")).rowCount,
			).toBe(0);
		} finally {
			await fixture.cleanup();
		}
	},
);
