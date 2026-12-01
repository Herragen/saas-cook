import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { dashboardSignUp } from "./dashboard-helpers";

test("project submissions survive a lost committed response and ignore an older search response", async ({
	page,
	baseURL,
}) => {
	test.setTimeout(120_000);
	const suffix = randomUUID().slice(0, 8);
	await dashboardSignUp(page, `project-retry-${suffix}@example.test`);
	const headers = { origin: baseURL ?? "" };
	const organization = await page.request.post("/api/v1/organizations", {
		headers,
		data: {
			name: "Retry studio",
			slug: `retry-${suffix}`,
			operationKey: randomUUID(),
		},
	});
	expect(organization.status()).toBe(200);
	const { id: organizationId } = await organization.json();
	const endpoint = `/api/v1/organizations/${organizationId}/projects`;
	await page.goto(`/en/organizations/${organizationId}/projects`);
	await expect(
		page.getByText("Loading projects…", { exact: true }),
	).toHaveCount(0);
	const newProject = page.getByRole("button", {
		name: "New project",
		exact: true,
	});
	const editor = page.getByRole("dialog", { name: "New project", exact: true });
	const list = page.locator(".projects-section");
	await expect(list).toBeVisible();
	await newProject.press("Enter");
	await expect(editor.getByLabel("Name", { exact: true })).toBeFocused();
	await expect(list).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(editor).toHaveCount(0);
	await expect(list).toBeVisible();
	await expect(newProject).toBeFocused();
	await newProject.click();
	await editor.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect(editor).toHaveCount(0);
	await expect(newProject).toBeFocused();
	await newProject.click();
	const projectName = editor.getByLabel("Name", { exact: true });
	const slug = editor.getByLabel("Slug", { exact: true });
	await projectName.pressSequentially("Café & Studio");
	await expect(slug).toHaveValue("cafe-studio");
	await projectName.fill("X");
	await expect(slug).toHaveValue("x-project");
	await projectName.fill("A".repeat(65));
	await expect(slug).toHaveValue("a".repeat(63));
	await slug.fill(`previous-${suffix}`);
	await projectName.fill("Previous query project");
	await expect(slug).toHaveValue(`previous-${suffix}`);
	await editor
		.getByLabel("Description", { exact: true })
		.fill("Keep this draft when the response is lost.");
	const submissions: unknown[] = [];
	let release = () => {};
	const pending = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/api/rpc/projects/create", async (route) => {
		submissions.push(route.request().postDataJSON());
		if (submissions.length === 1) {
			await pending;
			const response = await route.fetch();
			expect(response.status()).toBe(200);
			await route.abort("failed");
		} else await route.fulfill({ response: await route.fetch() });
	});
	await editor
		.getByRole("button", { name: "Create project", exact: true })
		.click();
	await expect(
		editor.getByRole("button", { name: "Saving…", exact: true }),
	).toBeDisabled();
	await expect(editor.locator("form")).toHaveAttribute("aria-busy", "true");
	await page.keyboard.press("Escape");
	await expect(editor).toBeVisible();
	await editor
		.locator("form")
		.evaluate((form) => (form as HTMLFormElement).requestSubmit());
	await expect.poll(() => submissions.length).toBe(1);
	release();
	await expect(editor.getByRole("status")).toContainText(
		"The operation could not be completed",
	);
	await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
		"Previous query project",
	);
	await expect(editor.getByLabel("Description", { exact: true })).toHaveValue(
		"Keep this draft when the response is lost.",
	);
	await editor
		.getByRole("button", { name: "Create project", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: "Previous query project", exact: true }),
	).toBeVisible();
	await expect(editor).toHaveCount(0);
	await expect(newProject).toBeFocused();
	expect(submissions).toHaveLength(2);
	expect(submissions[1]).toEqual(submissions[0]);
	const pageResult = await page.request.get(endpoint);
	expect((await pageResult.json()).items).toHaveLength(1);

	const create = await page.request.post(endpoint, {
		headers,
		data: {
			name: "Current query project",
			slug: `current-${suffix}`,
			operationKey: randomUUID(),
		},
	});
	expect(create.status()).toBe(200);
	let releaseOld = () => {};
	const oldResponse = new Promise<void>((resolve) => {
		releaseOld = resolve;
	});
	let delivered = () => {};
	const oldDelivered = new Promise<void>((resolve) => {
		delivered = resolve;
	});
	let queries = 0;
	await page.route("**/api/rpc/projects/list**", async (route) => {
		queries++;
		const index = queries;
		const response = await route.fetch();
		if (index === 1) await oldResponse;
		await route.fulfill({ response });
		if (index === 1) delivered();
	});
	const search = page.getByRole("searchbox", {
		name: "Search projects",
		exact: true,
	});
	await expect(
		page.getByRole("button", { name: "Search", exact: true }),
	).toHaveCount(0);
	await search.pressSequentially("Previous");
	await expect.poll(() => queries).toBe(1);
	await search.fill("Current");
	await expect(
		page.getByRole("heading", { name: "Current query project", exact: true }),
	).toBeVisible();
	releaseOld();
	await oldDelivered;
	await page.waitForLoadState("networkidle");
	await expect(
		page.getByRole("heading", { name: "Previous query project", exact: true }),
	).toHaveCount(0);
	await expect(
		page.getByRole("heading", { name: "Current query project", exact: true }),
	).toBeVisible();
});

test("project actions honor a different organization's denial and keep the rejected draft", async ({
	page,
	browser,
	baseURL,
}) => {
	test.setTimeout(120_000);
	const suffix = randomUUID().slice(0, 8);
	await dashboardSignUp(page, `project-owner-${suffix}@example.test`);
	const headers = { origin: baseURL ?? "" };
	const organization = await page.request.post("/api/v1/organizations", {
		headers,
		data: {
			name: "Private studio",
			slug: `private-${suffix}`,
			operationKey: randomUUID(),
		},
	});
	expect(organization.status()).toBe(200);
	const { id: organizationId } = await organization.json();
	const endpoint = `/api/v1/organizations/${organizationId}/projects`;
	const project = await page.request.post(endpoint, {
		headers,
		data: {
			name: "Private project",
			slug: `private-project-${suffix}`,
			operationKey: randomUUID(),
		},
	});
	expect(project.status()).toBe(200);
	const otherContext = await browser.newContext();
	try {
		const other = await otherContext.newPage();
		await dashboardSignUp(other, `project-outsider-${suffix}@example.test`);
		await other.goto(`/en/organizations/${organizationId}/projects`);
		await expect(
			other.getByText("You do not have permission for this operation.").first(),
		).toBeVisible();
		await expect(
			other.getByRole("heading", { name: "Private project", exact: true }),
		).toHaveCount(0);
		await other
			.getByRole("button", { name: "New project", exact: true })
			.click();
		const editor = other.getByRole("dialog", {
			name: "New project",
			exact: true,
		});
		await editor.getByLabel("Name", { exact: true }).fill("Rejected project");
		await editor.getByLabel("Slug", { exact: true }).fill(`rejected-${suffix}`);
		await editor
			.getByRole("button", { name: "Create project", exact: true })
			.click();
		await expect(editor.getByRole("status")).toContainText(
			"You do not have permission",
		);
		await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
			"Rejected project",
		);
		await expect(
			editor.getByRole("button", { name: "Create project", exact: true }),
		).toBeEnabled();
		const rows = await page.request.get(endpoint);
		expect(
			(await rows.json()).items.map((item: { name: string }) => item.name),
		).toEqual(["Private project"]);
	} finally {
		await otherContext.close();
	}
});

test("Projects belong directly to their Organization and obsolete requests are rejected", async ({
	page,
	baseURL,
}) => {
	test.setTimeout(120_000);
	const suffix = randomUUID().slice(0, 8);
	await dashboardSignUp(page, `direct-project-${suffix}@example.test`);
	const headers = { origin: baseURL ?? "" };
	const organization = await page.request.post("/api/v1/organizations", {
		headers,
		data: {
			name: "Direct projects",
			slug: `direct-${suffix}`,
			operationKey: randomUUID(),
		},
	});
	expect(organization.status()).toBe(200);
	const { id: organizationId } = await organization.json();
	const endpoint = `/api/v1/organizations/${organizationId}`;
	expect((await page.request.get(`${endpoint}/workspaces`)).status()).toBe(404);
	expect(
		(
			await page.request.post(`${endpoint}/projects`, {
				headers,
				data: {
					name: "Obsolete assignment",
					slug: `obsolete-${suffix}`,
					operationKey: randomUUID(),
					workspaceId: null,
				},
			})
		).status(),
	).toBe(422);
	await page.goto(`/en/organizations/${organizationId}/projects`);
	await expect(
		page.getByRole("region", { name: "Workspaces", exact: true }),
	).toHaveCount(0);
	await page.getByRole("button", { name: "New project", exact: true }).click();
	const editor = page.getByRole("dialog", { name: "New project", exact: true });
	await expect(editor.getByLabel("Workspace", { exact: true })).toHaveCount(0);
	await expect(
		editor.getByLabel("Primary domain", { exact: true }),
	).toHaveCount(0);
	await editor.getByLabel("Name", { exact: true }).fill("Organization project");
	await expect(editor.getByLabel("Slug", { exact: true })).toHaveValue(
		"organization-project",
	);
	await editor
		.getByLabel("Description", { exact: true })
		.fill("A project in this organization.");
	await editor
		.getByRole("button", { name: "Create project", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: "Organization project", exact: true }),
	).toBeVisible();
	const rows = (await (await page.request.get(`${endpoint}/projects`)).json())
		.items;
	expect(rows).toHaveLength(1);
	expect(rows[0]).toMatchObject({
		organizationId,
		name: "Organization project",
		slug: "organization-project",
		description: "A project in this organization.",
	});
	expect(rows[0]).not.toHaveProperty("workspaceId");
	expect(
		(
			await page.request.post(`${endpoint}/projects/${rows[0].id}/move`, {
				headers,
				data: { version: 1, workspaceId: null },
			})
		).status(),
	).toBe(404);
	expect(rows[0]).not.toHaveProperty("primaryDomain");
	expect(
		(
			await page.request.get(`${endpoint}/projects/${rows[0].id}/domains`)
		).status(),
	).toBe(404);
	await page
		.getByRole("link", { name: "Organization project", exact: true })
		.click();
	await expect(page.getByLabel("Project name", { exact: true })).toHaveValue(
		"Organization project",
	);
	await expect(page.getByLabel("Primary domain", { exact: true })).toHaveCount(
		0,
	);
	await page
		.getByLabel("Project name", { exact: true })
		.fill("Renamed project");
	await page.getByRole("button", { name: "Save changes", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "Renamed project", exact: true }),
	).toBeVisible();
	await page.goto(`/es/organizations/${organizationId}/projects`);
	await expect(
		page.getByRole("heading", { name: "Proyectos", exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("region", { name: "Espacios de trabajo", exact: true }),
	).toHaveCount(0);
});
