import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { dashboardSignUp } from "./dashboard-helpers";

// The separate test host is synthetic and the production server runs on
// loopback. Production Chromium retains its normal local-network boundary.
test.use({
	launchOptions: { args: ["--disable-features=LocalNetworkAccessChecks"] },
});

const workflow = {
	version: 1,
	name: "Website test workflow",
	websiteUrl: "https://different.example.test/wrong",
	includeSubpages: true,
	nodes: [
		{
			id: "trigger",
			type: "workflow",
			position: { x: 40, y: 100 },
			data: {
				kind: "trigger",
				label: "On page load",
				config: { event: "page-load" },
			},
		},
		{
			id: "headline",
			type: "workflow",
			position: { x: 360, y: 100 },
			data: {
				kind: "dom",
				label: "Change headline",
				config: {
					selector: "h1",
					action: "text",
					value: "Published from the canvas",
				},
			},
		},
	],
	edges: [{ id: "edge", source: "trigger", target: "headline" }],
};

test("redirects a signed-out project visitor to sign-in", async ({ page }) => {
	const projectUrl = `/en/organizations/${randomUUID()}/projects/${randomUUID()}`;

	await page.goto(projectUrl);

	await expect(page).toHaveURL(/\/en\/account$/);
	await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
});

test("installs a published canvas on a separate website and preserves a conflicting draft", async ({
	page,
	context,
	baseURL,
}) => {
	test.setTimeout(90_000);
	if (!baseURL) throw new Error("A disposable browser application is required");
	const key = randomUUID().slice(0, 8);
	await dashboardSignUp(page, `visual-${key}@example.test`);
	const headers = { origin: baseURL };
	const organization = await page.request.post("/api/v1/organizations", {
		headers,
		data: {
			name: "Website browser test",
			slug: `visual-${key}`,
			operationKey: randomUUID(),
		},
	});
	expect(organization.ok()).toBeTruthy();
	const { id: org } = await organization.json();
	const projectList = `/en/organizations/${org}/projects`;
	await page.goto(projectList);
	await page.getByRole("button", { name: "New project", exact: true }).click();
	const create = page.getByRole("dialog", { name: "New project", exact: true });
	await create.getByLabel("Name", { exact: true }).fill("Publication studio");
	await create.getByLabel("Slug", { exact: true }).fill("publication-studio");
	await create
		.getByLabel("Primary domain", { exact: true })
		.fill("site.localhost");
	await create
		.getByRole("button", { name: "Create project", exact: true })
		.click();
	const projectRow = page
		.getByRole("listitem")
		.filter({ has: page.getByRole("heading", { name: "Publication studio" }) });
	await expect(projectRow).toContainText("site.localhost");
	const projectSearchBounds = await page
		.getByRole("searchbox", { name: "Search projects" })
		.boundingBox();
	if (!projectSearchBounds) throw new Error("Missing Projects search");
	await expect(page.locator(".notification-center")).toHaveCount(0);
	const projectLink = projectRow.getByRole("link", {
		name: "Publication studio",
		exact: true,
	});
	const projectUrl = await projectLink.getAttribute("href");
	if (!projectUrl) throw new Error("Missing Project route");
	const projectId = projectUrl.split("/").at(-1);
	await projectLink.click();
	await expect(page).toHaveURL(new URL(projectUrl, baseURL).href);
	await expect(page.locator(".notification-center")).toHaveCount(0);
	await expect(page.locator(".dashboard-footer-links a")).toHaveAttribute(
		"href",
		"/en/help",
	);
	await expect(
		page.getByRole("heading", { name: "Publication studio", exact: true }),
	).toBeVisible();
	const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
	await expect(
		breadcrumb.getByRole("link", { name: "Projects" }),
	).toHaveAttribute("href", projectList);
	const tabs = page.getByRole("tablist", { name: "Project tabs" });
	const pagesTab = tabs.getByRole("tab", { name: "Pages", exact: true });
	const settingsTab = tabs.getByRole("tab", { name: "Settings", exact: true });
	await expect(tabs).toHaveAttribute("data-variant", "line");
	await expect(pagesTab).toHaveCSS("border-bottom-width", "2px");
	await expect(pagesTab).not.toHaveCSS(
		"border-bottom-color",
		"rgba(0, 0, 0, 0)",
	);
	await pagesTab.focus();
	await page.keyboard.press("ArrowRight");
	await expect(settingsTab).toHaveAttribute("aria-selected", "true");
	await expect(settingsTab).not.toHaveCSS(
		"border-bottom-color",
		"rgba(0, 0, 0, 0)",
	);
	await expect(pagesTab).toHaveCSS("border-bottom-color", "rgba(0, 0, 0, 0)");
	await page.getByLabel("Project name").fill("Published studio");
	await page
		.getByLabel("Project description")
		.fill("A website project with a published workflow.");
	await page
		.getByLabel("Additional hostnames, one per line")
		.fill("shop.localhost");
	await page.getByRole("button", { name: "Save changes" }).click();
	await expect(page.getByText("Settings saved.")).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Published studio", exact: true }),
	).toBeVisible();
	await page.getByRole("tab", { name: "Activity" }).click();
	await expect(
		page.getByRole("region", { name: "Activity", exact: true }),
	).toContainText("Updated");
	await page.getByRole("tab", { name: "Integration" }).click();
	await expect(
		page.getByRole("heading", { name: "Preview bridge", exact: true }),
	).toHaveCount(0);
	await expect(
		page.getByText(
			"To make this LayerZ project work on your website and verify it, follow these steps:",
		),
	).toBeVisible();
	await expect(page.getByText(/LayerZ logs labeled/)).toContainText(
		"[Visual DXP]",
	);
	await expect(
		page.getByRole("tabpanel", { name: "Integration" }).getByRole("listitem"),
	).toHaveCount(3);
	const securityWarning = page
		.getByRole("alert")
		.filter({ hasText: "Website security settings" });
	await expect(securityWarning.locator("p")).toHaveCount(1);
	await expect(securityWarning).toContainText(
		`allow ${baseURL} in script-src and connect-src`,
	);
	await expect(securityWarning).toContainText(
		`If your site uses frame-ancestors, allow ${baseURL} there too.`,
	);
	await expect(securityWarning).toContainText(
		"preview workflows in the canvas and customize page elements",
	);
	await page.goto(`${projectUrl}?tab=integration#preview-bridge`);
	await expect(
		page.getByRole("heading", {
			name: "Website security settings",
			exact: true,
		}),
	).toBeFocused();
	const scripts = await page.getByLabel("Installation scripts").inputValue();
	expect(scripts.split("\n")).toHaveLength(3);
	expect(scripts).toContain("/bridge.js");
	await expect(
		page
			.getByRole("button", { name: "Copy scripts", exact: true })
			.locator("svg"),
	).toBeVisible();
	await page.getByRole("tab", { name: "Pages", exact: true }).click();
	const search = page.getByRole("searchbox", { name: "Search pages" });
	const projectHeader = page.locator("header").filter({
		has: page.getByRole("heading", { name: "Published studio", exact: true }),
	});
	const connectPage = projectHeader.getByRole("button", {
		name: "Connect Page",
		exact: true,
	});
	await expect(search).toHaveAttribute("placeholder", "Search pages");
	const [pageSearchBounds, archivedBounds] = await Promise.all([
		search.boundingBox(),
		page
			.getByRole("checkbox", { name: "Include archived pages" })
			.boundingBox(),
	]);
	if (!pageSearchBounds || !archivedBounds)
		throw new Error("Missing Pages filters");
	expect(pageSearchBounds.width).toBeCloseTo(projectSearchBounds.width);
	expect(pageSearchBounds.y + pageSearchBounds.height / 2).toBeCloseTo(
		archivedBounds.y + archivedBounds.height / 2,
	);
	await expect(page.getByRole("textbox", { name: "Page path" })).toHaveCount(0);
	const heading = projectHeader.getByRole("heading");
	const [headingBounds, connectBounds] = await Promise.all([
		heading.boundingBox(),
		connectPage.boundingBox(),
	]);
	if (!headingBounds || !connectBounds)
		throw new Error("Missing Project header");
	expect(connectBounds.x).toBeGreaterThanOrEqual(
		headingBounds.x + headingBounds.width,
	);
	const emptyPages = page.getByRole("region", {
		name: "This Project has no Pages yet.",
	});
	await expect(
		emptyPages.getByRole("heading", { name: "This Project has no Pages yet." }),
	).toBeVisible();
	await expect(emptyPages).toContainText(
		"Use Connect Page to add a page from your website.",
	);
	await expect(emptyPages).toHaveCSS("border-top-style", "dashed");
	await expect(emptyPages).toHaveCSS("text-align", "center");
	await expect(emptyPages.getByRole("button")).toHaveCount(0);
	await connectPage.press("Enter");
	const connect = page.getByRole("dialog", { name: "Connect Page" });
	const pathInput = connect.getByRole("textbox", { name: "Page path" });
	const includeSubpages = connect.getByRole("checkbox", {
		name: "Include subpages",
	});
	await expect(connect).toContainText("Connect a customized user journey");
	await expect(pathInput).toHaveAttribute("placeholder", "/");
	await expect(pathInput).toBeFocused();
	await expect(includeSubpages).not.toBeChecked();
	await connect.getByRole("button", { name: "Cancel" }).click();
	await expect(connectPage).toBeFocused();
	await connectPage.press("Enter");
	await expect(pathInput).toBeFocused();
	await pathInput.fill("//invalid");
	await connect
		.getByRole("button", { name: "Connect Page", exact: true })
		.click();
	await expect(connect.getByRole("alert")).toContainText("Enter a path");
	await pathInput.clear();
	await includeSubpages.check();
	await connect
		.getByRole("button", { name: "Connect Page", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: "/", exact: true }),
	).toBeVisible();
	await page
		.getByRole("navigation", { name: "Breadcrumb" })
		.getByRole("link", { name: "Published studio" })
		.click();
	await expect(
		page.getByRole("link", { name: "site.localhost/", exact: true }),
	).toBeVisible();
	await expect(emptyPages).toHaveCount(0);
	await connectPage.click();
	await expect(includeSubpages).not.toBeChecked();
	await pathInput.fill("products/?campaign=spring");
	await connect
		.getByRole("button", { name: "Connect Page", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: "/products", exact: true }),
	).toBeVisible();
	await expect(page.locator(".dxp-builder")).toBeVisible();
	await expect(
		page.locator('[data-slot="badge"]').filter({ hasText: /^Draft$/ }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Publish", exact: true }).locator("svg"),
	).toBeVisible();
	await expect(page.locator(".dxp-current-website > svg")).toBeVisible();
	const canvas = page.url();
	await page
		.getByRole("navigation", { name: "Breadcrumb" })
		.getByRole("link", { name: "Published studio" })
		.click();
	await search.fill("missing");
	await expect(page.getByText("No pages match your search.")).toBeVisible();
	await search.fill("products");
	const pageLink = page.getByRole("link", {
		name: "site.localhost/products",
		exact: true,
	});
	await pageLink.click();
	await expect(page).toHaveURL(canvas);
	const pageId = new URL(canvas).pathname.split("/").at(-1);
	const delivery = `/api/dxp/projects/${projectId}/workflow?path=%2Fproducts`;
	const importFile = (value: object) => ({
		name: "workflow.json",
		mimeType: "application/json",
		buffer: Buffer.from(JSON.stringify(value)),
	});
	const saved = page.waitForResponse(
		(response) =>
			response.url().endsWith("/api/rpc/pages/save") && response.ok(),
		{ timeout: 15_000 },
	);
	await page.locator('input[type="file"]').setInputFiles(importFile(workflow));
	await saved;
	expect(
		(
			await page.request.get(delivery, {
				headers: { origin: "https://shop.localhost" },
			})
		).status(),
	).toBe(204);
	await page.reload();
	await expect(
		page.getByText("Change headline", { exact: true }),
	).toBeVisible();
	await page.getByRole("button", { name: "Publish", exact: true }).click();
	await expect(page.getByText("Published", { exact: true })).toBeVisible();
	const site = await context.newPage();
	await site.route(/^https?:\/\/(?:site|shop|rejected)\.localhost\//, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: `<!doctype html><html><head>${scripts}</head><body><h1>Original headline</h1></body></html>`,
		}),
	);
	for (const url of [
		"http://site.localhost/products/",
		"https://shop.localhost/products?campaign=spring#details",
	]) {
		await site.goto(url);
		await expect(site.getByRole("heading")).toHaveText(
			"Published from the canvas",
		);
	}
	await site.goto("https://shop.localhost/Products");
	await expect(site.getByRole("heading")).toHaveText("Original headline");
	const mismatch = site.waitForEvent("console", {
		predicate: (event) => event.text().includes("Project’s domains"),
	});
	await site.goto("https://rejected.localhost/products");
	await mismatch;
	await expect(site.getByRole("heading")).toHaveText("Original headline");
	expect(
		(
			await page.request.get(delivery, {
				headers: { origin: "https://shop.localhost:8443" },
			})
		).status(),
	).toBe(403);

	await expect(page.getByText(/^Live at /)).toHaveCount(0);
	const canvasWarning = page.getByText("Unpublished changes", { exact: true });
	await expect(canvasWarning).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Unpublish", exact: true }),
	).toHaveCount(0);

	for (const name of ["Page path", "Delete Page", "Change target website"]) {
		await expect(page.getByRole("button", { name, exact: true })).toHaveCount(
			0,
		);
	}

	const second = await context.newPage();
	await second.goto(canvas);
	await expect(second.locator(".dxp-builder")).toBeVisible();
	await page.goto(projectUrl);
	const table = page.getByRole("table", { name: "Pages", exact: true });
	const pageRow = (path: string) =>
		table.getByRole("row").filter({
			has: page.getByRole("link", {
				name: `site.localhost${path}`,
				exact: true,
			}),
		});
	const actions = (row: Locator) =>
		row.getByRole("button", { name: /^Actions for / });
	const selectAction = async (row: Locator, name: string) => {
		await actions(row).click();
		await page.getByRole("menuitem", { name, exact: true }).click();
	};
	await selectAction(pageRow("/products"), "Edit path");
	const rename = page.getByRole("dialog", { name: "Edit path" });
	await rename.getByRole("textbox", { name: "Page path" }).fill("/new-path/");
	await rename.getByRole("button", { name: "Save path", exact: true }).click();
	await pageRow("/new-path")
		.getByRole("link", { name: "site.localhost/new-path" })
		.click();
	await expect(page).toHaveURL(canvas);
	await expect(page.getByText("Published", { exact: true })).toBeVisible();
	await expect(canvasWarning).toBeVisible();
	await second
		.locator('input[type="file"]')
		.setInputFiles(importFile({ ...workflow, name: "Unsaved local workflow" }));
	await expect(
		second.locator(".project-canvas-toolbar[role=alert]"),
	).toContainText("someone saved a newer version");
	await expect(
		second.getByRole("button", { name: "Download draft" }),
	).toBeVisible();
	expect(
		(
			await page.request.get(delivery, {
				headers: { origin: "https://shop.localhost" },
			})
		).status(),
	).toBe(200);
	await page.getByRole("button", { name: "Publish", exact: true }).click();
	await expect(page.getByText("Published", { exact: true })).toBeVisible();
	await expect(canvasWarning).toHaveCount(0);
	expect(
		(
			await page.request.get(delivery, {
				headers: { origin: "https://shop.localhost" },
			})
		).status(),
	).toBe(204);
	await site.goto("https://shop.localhost/new-path");
	await expect(site.getByRole("heading")).toHaveText(
		"Published from the canvas",
	);
	await page.goto(projectUrl);
	await expect(
		table.getByRole("columnheader", { name: "Status", exact: true }),
	).toBeVisible();
	await expect(
		table.getByRole("columnheader", { name: "Updated at" }),
	).toBeVisible();
	const row = pageRow("/new-path");
	await expect(
		row.getByRole("cell", { name: "Published", exact: true }),
	).toBeVisible();
	const unpublishedBadge = (target: Locator) =>
		target.getByText("Unpublished changes", { exact: true });
	await expect(unpublishedBadge(row)).toHaveCount(0);
	const time = row.locator("time");
	await expect(time).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
	const publishedAt = await time.getAttribute("datetime");
	await expect(row.getByRole("button")).toHaveCount(1);
	await actions(row).click();
	await expect(page.getByRole("menuitem")).toHaveCount(5);
	await page.keyboard.press("Escape");
	await expect(actions(row)).toBeFocused();
	const badge = row.getByRole("cell", {
		name: "Includes subpages",
		exact: true,
	});
	await expect(badge).toHaveCount(0);

	await site.goto("https://shop.localhost/new-path/child");
	await expect(site.getByRole("heading")).toHaveText("Original headline");
	await selectAction(row, "Include subpages");
	const subpagesRow = pageRow("/new-path/");
	const subpagesBadge = subpagesRow.getByRole("cell", {
		name: "Includes subpages",
		exact: true,
	});
	await expect(subpagesBadge).toBeVisible();
	await expect(subpagesRow.locator("time")).not.toHaveAttribute(
		"datetime",
		publishedAt ?? "",
	);
	await page.reload();
	await expect(subpagesBadge).toBeVisible();
	await site.reload();
	await expect(site.getByRole("heading")).toHaveText(
		"Published from the canvas",
	);
	for (const path of ["/new-path", "/new-path/", "/new-path/child/"]) {
		await site.goto(`https://shop.localhost${path}`);
		await expect(site.getByRole("heading")).toHaveText(
			"Published from the canvas",
		);
	}
	await selectAction(subpagesRow, "Exclude subpages");
	await expect(row).toBeVisible();
	await expect(badge).toHaveCount(0);
	await site.reload();
	await expect(site.getByRole("heading")).toHaveText("Original headline");

	await selectAction(row, "Disable page");
	await expect(
		row.getByRole("cell", { name: "Disabled", exact: true }),
	).toBeVisible();
	await site.goto("https://shop.localhost/new-path");
	await expect(site.getByRole("heading")).toHaveText("Original headline");
	await selectAction(row, "Archive page");
	await expect(row).toHaveCount(0);
	await page.getByLabel("Include archived pages").check();
	await expect(
		row.getByRole("cell", { name: "Archived", exact: true }),
	).toBeVisible();
	await selectAction(row, "Restore page");
	await expect(
		row.getByRole("cell", { name: "Disabled", exact: true }),
	).toBeVisible();
	await selectAction(row, "Activate page");
	await expect(
		row.getByRole("cell", { name: "Published", exact: true }),
	).toBeVisible();
	await site.reload();
	await expect(site.getByRole("heading")).toHaveText(
		"Published from the canvas",
	);

	await actions(row).press("Enter");
	await page.getByRole("menuitem", { name: "Edit path" }).press("Enter");
	await expect(
		rename.getByRole("textbox", { name: "Page path" }),
	).toBeFocused();
	await rename.getByRole("textbox", { name: "Page path" }).fill("/renamed");
	await rename.getByRole("button", { name: "Save path" }).click();
	const renamed = pageRow("/renamed");
	await expect(
		renamed.getByRole("cell", { name: "Published", exact: true }),
	).toBeVisible();
	await expect(renamed.getByText(/^Live at /)).toHaveCount(0);
	await expect(unpublishedBadge(renamed)).toBeVisible();
	await expect(actions(renamed)).toBeFocused();
	await selectAction(renamed, "Edit path");
	await rename.getByRole("textbox", { name: "Page path" }).fill("/new-path");
	await rename.getByRole("button", { name: "Save path" }).click();
	await expect(
		row.getByRole("cell", { name: "Published", exact: true }),
	).toBeVisible();

	await expect(unpublishedBadge(row)).toHaveCount(0);
	const rootRow = pageRow("/");
	await expect(
		rootRow.getByRole("cell", { name: "Includes subpages", exact: true }),
	).toBeVisible();
	await expect(
		rootRow.getByRole("cell", { name: "Draft", exact: true }),
	).toBeVisible();
	await selectAction(rootRow, "Exclude subpages");
	await expect(
		rootRow.getByRole("cell", { name: "Includes subpages", exact: true }),
	).toHaveCount(0);
	await selectAction(rootRow, "Remove page");
	const remove = page.getByRole("dialog", { name: "Remove page" });
	await remove.getByRole("button", { name: "Cancel" }).click();
	await expect(actions(rootRow)).toBeFocused();
	await selectAction(rootRow, "Remove page");
	await remove.getByRole("button", { name: "Remove page" }).click();
	await expect(rootRow).toHaveCount(0);

	const viewport = page.viewportSize();
	await page.setViewportSize({ width: 390, height: 844 });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
		390,
	);
	await actions(row).click();
	await expect(page.getByRole("menuitem", { name: "Edit path" })).toBeVisible();
	await page.keyboard.press("Escape");
	if (viewport) await page.setViewportSize(viewport);
	await page.goto(`${projectUrl}?tab=settings`);
	await page.getByLabel("Additional hostnames, one per line").fill("");
	await page.getByRole("button", { name: "Save changes" }).click();
	await expect(page.getByText("Settings saved.")).toBeVisible();
	const removed = site.waitForEvent("console", {
		predicate: (event) => event.text().includes("Project’s domains"),
	});
	await site.goto("https://shop.localhost/new-path");
	await removed;
	expect(
		(
			await page.request.get(delivery, {
				headers: { origin: "https://shop.localhost" },
			})
		).status(),
	).toBe(403);
	await expect(site.getByRole("heading")).toHaveText("Original headline");
	await page.goto(projectList);
	await page
		.getByRole("button", { name: "Actions for Published studio" })
		.click();
	await page.getByRole("menuitem", { name: "Disable" }).click();
	await expect(page.getByText("Inactive", { exact: true })).toBeVisible();
	const inactiveDelivery = site.waitForResponse((response) =>
		response.url().includes(`/api/dxp/projects/${projectId}/workflow`),
	);
	await site.goto("https://site.localhost/new-path");
	expect((await inactiveDelivery).status()).toBe(204);
	await expect(site.getByRole("heading")).toHaveText("Original headline");
	await page.goto(canvas);
	await expect(page.getByText("Published", { exact: true })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Unpublish", exact: true }),
	).toHaveCount(0);
	const stored = await page.request.get(
		`/api/v1/organizations/${org}/projects/${projectId}/pages/${pageId}`,
	);
	expect(await stored.json()).toMatchObject({
		path: "/new-path",
		publishedPath: "/new-path",
		hasUnpublishedChanges: false,
	});
});

async function verifyWebsitePreview(
	page: Page,
	baseURL: string | undefined,
	mode: "direct" | "no-bridge" | "blocked",
) {
	test.setTimeout(90_000);
	if (!baseURL) throw new Error("A disposable browser application is required");
	const key = randomUUID().slice(0, 8);
	await dashboardSignUp(page, `preview-${key}@example.test`);
	const headers = { origin: baseURL };
	const organization = await page.request.post("/api/v1/organizations", {
		headers,
		data: {
			name: "Preview test",
			slug: `preview-${key}`,
			operationKey: randomUUID(),
		},
	});
	expect(organization.ok()).toBeTruthy();
	const { id: org } = await organization.json();
	const project = await page.request.post(
		`/api/v1/organizations/${org}/projects`,
		{
			headers,
			data: {
				name: "Preview studio",
				slug: "preview-studio",
				primaryDomain: "www.iana.org",
				operationKey: randomUUID(),
			},
		},
	);
	expect(project.ok()).toBeTruthy();
	const { id: projectId } = await project.json();
	const path = `/api/v1/organizations/${org}/projects/${projectId}/pages`;
	const created = await page.request.post(path, {
		headers,
		data: { path: "/domains/reserved", operationKey: randomUUID() },
	});
	expect(created.ok()).toBeTruthy();
	const { id: pageId, version } = await created.json();
	const saved = await page.request.put(`${path}/${pageId}/draft`, {
		headers,
		data: {
			version,
			path: "/domains/reserved",
			workflow: JSON.stringify({
				...workflow,
				websiteUrl: "https://www.iana.org/domains/reserved",
				includeSubpages: false,
			}),
		},
	});
	expect(saved.ok()).toBeTruthy();
	const target = "https://www.iana.org/domains/reserved";
	const bridgeSetupHref = `/en/organizations/${org}/projects/${projectId}?tab=integration#preview-bridge`;
	const connectingLabel = "Connecting to the preview bridge…";
	let hostedSessions = 0;
	page.on("request", (request) => {
		if (new URL(request.url()).pathname.startsWith("/api/preview/sessions/"))
			hostedSessions++;
	});
	await page.route(target, (route) =>
		route.fulfill({
			headers: {
				"Content-Type": "text/html",
				"Content-Security-Policy": `frame-ancestors ${mode === "blocked" ? "'none'" : baseURL}`,
			},
			body:
				mode === "direct"
					? `<script src="${baseURL}/bridge.js" data-parent-origin="${baseURL}"></script><h1>Direct preview fixture</h1>`
					: "<h1>Direct page without a bridge</h1>",
		}),
	);
	const hostedWarning = (dialog: Locator) =>
		dialog
			.getByRole("status")
			.filter({ hasText: "Experimental hosted preview." });
	async function checkConnectionWarning(dialog: Locator) {
		const warning = hostedWarning(dialog);
		if (mode === "direct") {
			await expect(warning).toHaveCount(0);
			return;
		}
		await expect(warning).toBeVisible();
		await expect(warning).toContainText(
			"For best results, install the preview bridge script on your site.",
		);
		await expect(
			warning.getByRole("link", { name: "bridge script", exact: true }),
		).toHaveAttribute("href", bridgeSetupHref);
	}
	async function connectPreview(dialog: Locator) {
		const frame = dialog.locator("iframe");
		await expect(frame).toHaveAttribute("src", target);
		if (mode === "direct") return;
		const sessionsBefore = hostedSessions;
		const offer = dialog.getByRole("button", { name: "Use hosted preview" });
		await expect(offer).toBeVisible({ timeout: 10_000 });
		await expect(hostedWarning(dialog)).toHaveCount(0);
		await expect(
			dialog.getByRole("status").filter({ hasText: /^Connecting/ }),
		).toHaveCount(0);
		await expect(frame).toHaveAttribute("src", target);
		if (mode === "no-bridge")
			await expect(
				frame.contentFrame().getByRole("heading", {
					name: "Direct page without a bridge",
				}),
			).toBeVisible();
		expect(hostedSessions).toBe(sessionsBefore);
		await offer.click();
		await expect(frame).toHaveAttribute("src", /\/api\/preview\/content\//, {
			timeout: 25_000,
		});
	}
	await page.goto(
		`/en/organizations/${org}/projects/${projectId}/pages/${pageId}`,
	);
	await page
		.getByRole("button", { name: "Test workflow", exact: true })
		.click();
	const preview = page.getByRole("dialog", { name: "Preview workflow" });
	await expect(preview).toBeVisible();
	const run = preview.getByRole("button", {
		name: "Run workflow",
		exact: true,
	});
	const connectingStatus = preview
		.getByRole("status")
		.filter({ hasText: connectingLabel });
	if (mode === "no-bridge") await expect(connectingStatus).toBeVisible();
	await connectPreview(preview);
	if (mode === "direct") {
		const builder = page.locator(".dxp-builder.dxp-theme-layerz");
		const node = builder.locator(".dxp-node").first();
		const icons = builder.locator(
			".dxp-node-icon, .dxp-node-library-button:not(.dxp-node-library-more)",
		);
		const readIconColors = () =>
			icons.evaluateAll((elements) =>
				elements.map((element) => {
					const { color, backgroundColor } = getComputedStyle(element);
					return { color, backgroundColor };
				}),
			);
		await page.emulateMedia({ colorScheme: "light" });
		await expect(builder).toHaveCSS("background-color", "rgb(248, 250, 252)");
		await expect(node).toHaveCSS("background-color", "rgb(255, 255, 255)");
		await expect(run).toHaveCSS("background-color", "rgb(113, 44, 246)");
		const lightIcons = await readIconColors();
		expect(lightIcons.length).toBeGreaterThan(2);
		expect(lightIcons).toContainEqual({
			color: "rgb(83, 147, 97)",
			backgroundColor: "rgb(232, 243, 233)",
		});
		await page.emulateMedia({ colorScheme: "dark" });
		await expect(builder).toHaveCSS("background-color", "rgb(16, 16, 16)");
		await expect(node).toHaveCSS("background-color", "rgb(25, 25, 25)");
		await expect(run).toHaveCSS("background-color", "rgb(128, 171, 255)");
		await expect(run).toHaveCSS("color", "rgb(36, 8, 109)");
		await expect.poll(readIconColors).toEqual(
			lightIcons.map(({ color, backgroundColor }) => ({
				color: backgroundColor,
				backgroundColor: color,
			})),
		);
		await page.emulateMedia({ colorScheme: "light" });
		await expect.poll(readIconColors).toEqual(lightIcons);
	}
	await run.click();
	await expect(connectingStatus).toHaveCount(0);
	await checkConnectionWarning(preview);
	await expect(
		preview
			.frameLocator("iframe")
			.getByRole("heading", { name: "Published from the canvas" }),
	).toBeVisible();
	if (mode === "no-bridge") {
		const popup = page.waitForEvent("popup");
		await hostedWarning(preview)
			.getByRole("link", { name: "bridge script", exact: true })
			.click();
		const settings = await popup;
		await expect(settings).toHaveURL(new URL(bridgeSetupHref, baseURL).href);
		await expect(
			settings.getByRole("heading", {
				name: "Website security settings",
				exact: true,
			}),
		).toBeInViewport();
		await expect(
			settings.getByRole("textbox", {
				name: "Installation scripts",
				exact: true,
			}),
		).toHaveValue(/<script defer src="[^"]+\/bridge\.js"/);
		await settings.close();
	}
	await page.keyboard.press("Escape");
	await page
		.locator(".react-flow__node")
		.filter({ hasText: "Change headline" })
		.click();
	await page.getByRole("button", { name: "Edit page", exact: true }).click();
	const picker = page.getByRole("dialog");
	await connectPreview(picker);
	const saveChanges = picker.getByRole("button", {
		name: "Save changes",
		exact: true,
	});
	await expect(saveChanges).toBeEnabled({ timeout: 20_000 });
	await checkConnectionWarning(picker);
	await picker
		.frameLocator("iframe")
		.getByRole("heading", { level: 1 })
		.click();
	const text = picker.getByRole("textbox", {
		name: "Change text",
		exact: true,
	});
	await expect(text).toBeVisible();
	await text.fill("Picked through preview");
	await saveChanges.click();
	await expect(picker).toHaveCount(0);
	if (mode === "direct") expect(hostedSessions).toBe(0);
}

for (const mode of ["direct", "no-bridge", "blocked"] as const) {
	test(`runs workflows and picks elements using the ${mode} preview fixture`, ({
		page,
		baseURL,
	}) => verifyWebsitePreview(page, baseURL, mode));
}
