import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
	type CustomerFixtureEnv,
	customerFixturePassword,
	customerFixtureRuntime,
} from "../../packages/testing/src/example-customers/fixture";

test("data jobs, restricted audit, personal preferences and deletion preparation work with real sessions and worker", async ({
	page,
	baseURL,
}, info) => {
	test.setTimeout(90000);
	const runtime = customerFixtureRuntime(
		process.env as CustomerFixtureEnv,
		baseURL ?? "http://localhost:3102",
	);
	try {
		const owner = await runtime.human(`data-jobs-${randomUUID()}@example.test`);
		const org = await runtime.tenancy.createOrganization(owner.actor, {
			name: "Data jobs studio",
			slug: `data-jobs-${randomUUID()}`,
			operationKey: randomUUID(),
		});
		await page.context().addCookies(
			owner.cookie.split("; ").map((item) => {
				const i = item.indexOf("=");
				return {
					name: item.slice(0, i),
					value: item.slice(i + 1),
					url: runtime.origin,
				};
			}),
		);
		const created = await page.request.post(
			`/api/v1/organizations/${org.id}/projects`,
			{
				headers: { origin: runtime.origin },
				data: {
					name: "CSV source project",
					slug: "csv-source",
					operationKey: randomUUID(),
				},
			},
		);
		expect(created.ok()).toBe(true);
		await page.goto(`/en/organizations/${org.id}/projects`);
		await page
			.getByRole("link", { name: "CSV source project", exact: true })
			.click();
		await page.getByRole("tab", { name: "Settings", exact: true }).click();
		await expect(page.locator("#settings-project-name")).toBeVisible();
		await expect(
			page.getByRole("region", { name: "Files", exact: true }),
		).toHaveCount(0);

		const project = await created.json();
		const contents = Buffer.from(
			"name,slug\nImported through UI,ui-imported\n",
		);
		const filesPath = `/api/v1/organizations/${org.id}/projects/${project.id}/files`;
		const initiated = await page.request.post(filesPath, {
			headers: { origin: runtime.origin },
			data: {
				name: "projects.csv",
				contentType: "text/csv",
				bytes: contents.length,
				sha256: createHash("sha256").update(contents).digest("hex"),
				operationKey: randomUUID(),
			},
		});
		expect(initiated.ok()).toBe(true);
		const { file, url, headers } = await initiated.json();
		const uploaded = await fetch(url, {
			method: "PUT",
			headers,
			body: contents,
		});
		expect(uploaded.ok).toBe(true);
		const verified = await page.request.post(
			`${filesPath}/${file.id}/finalize`,
			{
				headers: { origin: runtime.origin },
				data: {},
			},
		);
		expect(verified.ok()).toBe(true);
		const downloadedSource = await page.request.get(
			`${filesPath}/${file.id}/download`,
		);
		expect(downloadedSource.ok()).toBe(true);
		expect(
			Buffer.from((await downloadedSource.json()).base64, "base64"),
		).toEqual(contents);
		await page.goto(`/en/organizations/${org.id}/data`);
		await page
			.getByLabel("Source project")
			.selectOption({ label: "CSV source project" });
		await page
			.getByLabel("Verified CSV file")
			.selectOption({ label: "projects.csv" });
		await page.getByRole("button", { name: "Dry run", exact: true }).click();
		await expect(
			page.getByRole("status").filter({ hasText: "row checked" }),
		).toContainText("1 row checked");
		await page
			.getByRole("button", { name: "Start import", exact: true })
			.click();
		await expect(
			page.locator(".feature-list").filter({ hasText: "projects.import" }),
		).toContainText("complete", { timeout: 25000 });
		await page
			.getByRole("button", { name: "Projects CSV", exact: true })
			.click();
		const job = page
			.locator(".feature-list li")
			.filter({ hasText: "projects.export" });
		await expect(
			job.getByRole("button", { name: "Download", exact: true }),
		).toBeVisible({ timeout: 25000 });
		const pending = page.waitForEvent("download");
		await job.getByRole("button", { name: "Download", exact: true }).click();
		const downloaded = await pending;
		expect(
			await readFile((await downloaded.path()) as string, "utf8"),
		).toContain("Imported through UI");
		const bell = page.getByRole("button", {
			name: "Notifications",
			exact: true,
		});
		await page.route(
			"**/api/rpc/notifications/list",
			(route) => route.fulfill({ status: 503 }),
			{ times: 1 },
		);
		await bell.focus();
		await page.keyboard.press("Enter");
		const feed = page.getByRole("dialog", { name: "Notifications" });
		await expect(feed.getByRole("alert")).toHaveText(
			"Notifications could not be loaded.",
		);
		await feed.getByRole("button", { name: "Try again" }).click();
		await expect(feed.getByText("A data job finished.").first()).toBeVisible({
			timeout: 15_000,
		});
		const first = feed.getByRole("listitem").first();
		await first.getByRole("button", { name: "Mark as read" }).click();
		await expect(first.getByRole("status")).toHaveText("Read");
		await page.keyboard.press("Escape");
		await expect(bell).toBeFocused();
		await bell.click();
		await expect(
			feed.getByRole("listitem").first().getByRole("status"),
		).toHaveText("Read");
		await feed.getByRole("button", { name: "Close" }).click();
		const other = await runtime.tenancy.createOrganization(owner.actor, {
			name: "Other notification organization",
			slug: `other-jobs-${randomUUID()}`,
			operationKey: randomUUID(),
		});
		await page.goto(`/en/organizations/${other.id}`);
		await bell.click();
		await expect(feed.getByRole("status")).toHaveText(
			"You have no notifications for this organization.",
		);
		await feed.getByRole("button", { name: "Close" }).click();
		await page.goto(`/en/organizations/${org.id}/settings`);
		await expect(
			page.getByRole("heading", { name: "Restricted audit log" }),
		).toBeVisible();
		const grant = page.getByRole("button", {
			name: "Grant access",
			exact: true,
		});
		await expect(grant).toBeVisible();
		await runtime.identityPool.query(
			"UPDATE identity.session SET authenticated_at=now()-interval '6 minutes' WHERE id=$1",
			[owner.actor.sessionId],
		);
		await grant.click();
		const challenge = page.getByRole("dialog", {
			name: "Confirm your identity",
		});
		await expect(challenge).toBeVisible();
		await challenge.getByRole("button", { name: "Use your password" }).click();
		await challenge
			.getByLabel("Password", { exact: true })
			.fill(customerFixturePassword);
		await challenge
			.getByRole("button", { name: "Verify", exact: true })
			.click();
		await expect(challenge).not.toBeVisible();
		await expect(grant).toBeFocused();
		await expect(
			page.getByText("Identity confirmed. Review and confirm your changes."),
		).toBeVisible();
		await grant.click();
		await page
			.getByRole("button", { name: "Query audit log", exact: true })
			.click();
		await expect(
			page.getByRole("table", { name: "Security events" }),
		).toBeVisible();
		await page.goto(`/en/organizations/${org.id}#privacy`);
		await page
			.getByLabel("Allow optional analytics for this organization")
			.click();
		await expect(
			page.getByLabel("Allow optional analytics for this organization"),
		).not.toBeChecked();
		await page.goto("/en/privacy");
		await page.getByLabel("Email when data jobs finish").click();
		await expect(
			page
				.getByRole("region", { name: "Optional notifications" })
				.getByRole("status"),
		).toContainText("Operation completed");
		await page.getByRole("button", { name: "Check ownership" }).click();
		await expect(page.locator("main")).toContainText(
			"Needs successor or deletion",
		);
		await expect(
			page.getByRole("button", { name: "Prepare deletion request" }),
		).toBeDisabled();
		await page.goto(`/en/organizations/${org.id}/privacy`);
		await page
			.getByRole("button", { name: "Prepare deletion request" })
			.click();
		await expect(
			page.getByRole("button", { name: "Confirm deletion", exact: true }),
		).toBeDisabled();
		await page
			.getByRole("button", { name: "Cancel request", exact: true })
			.click();
		await expect(
			page.getByRole("button", { name: "Prepare deletion request" }),
		).toBeVisible();
		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: "dark" });
		await page.goto(`/es/organizations/${org.id}/settings`);
		await expect(
			page.getByRole("heading", { name: "Configuración de la organización" }),
		).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);
		await page.screenshot({
			path: info.outputPath("data-jobs-settings-es-mobile.png"),
			fullPage: true,
		});
		await page.goto(`/es/organizations/${org.id}#privacy`);
		await expect(
			page.getByRole("tab", { name: "Privacidad", selected: true }),
		).toBeVisible();
		const organizationAnalytics = page.getByLabel(
			"Permitir analítica opcional de esta organización",
		);
		await expect(organizationAnalytics).toBeVisible();
		await expect(organizationAnalytics).not.toBeChecked();
		await page.goto(`/es/organizations/${org.id}/data`);
		await expect(
			page.getByRole("heading", { name: "Datos de la organización" }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Proyectos CSV", exact: true }),
		).toBeVisible();
		await page.goto("/es/privacy");
		await expect(
			page.getByRole("heading", { name: "Privacidad y preferencias" }),
		).toBeVisible();
		await expect(
			page.getByLabel("Correo al terminar trabajos de datos"),
		).toBeVisible();
		await page.goto("/es/help");
		await expect(
			page.getByRole("heading", { name: "Centro de ayuda" }),
		).toBeVisible();
		await page.goto("/en/about");
		await expect(
			page.getByRole("heading", { name: "SaaS Cook", exact: true }),
		).toBeVisible();
	} finally {
		await runtime.close();
	}
});
