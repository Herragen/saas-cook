import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { Pool } from "pg";
import { dashboardSignUp } from "./dashboard-helpers";

async function ageSessionAssurance(page: Page) {
	const current = await page.request.get("/api/auth/get-session");
	expect(current.ok()).toBe(true);
	const { session } = await current.json();
	const connectionString = process.env.IDENTITY_DATABASE_URL;
	if (!connectionString)
		throw new Error("An isolated identity database is required");
	const identity = new Pool({ connectionString, max: 1 });
	try {
		const aged = await identity.query(
			"UPDATE identity.session SET authenticated_at=now()-interval '6 minutes' WHERE id=$1",
			[session.id],
		);
		expect(aged.rowCount).toBe(1);
	} finally {
		await identity.end();
	}
	return session.id as string;
}

test("an older sign-in keeps account settings available and opens verification where fresh assurance is needed", async ({
	page,
}, testInfo) => {
	const id = randomUUID().slice(0, 8);
	const email = `account-freshness-${id}@example.test`;
	await dashboardSignUp(page, email);
	const organizationName = `Account freshness ${id}`;
	const created = await page.request.post("/api/v1/organizations", {
		headers: { origin: new URL(page.url()).origin },
		data: {
			name: organizationName,
			slug: `account-freshness-${id}`,
			operationKey: randomUUID(),
		},
	});
	expect(created.status()).toBe(200);
	const sessionId = await ageSessionAssurance(page);
	const restricted = await page.request.get("/api/auth/list-sessions");
	expect(restricted.status()).toBe(403);
	expect((await restricted.json()).code).toBe("SESSION_NOT_FRESH");

	for (const locale of ["en", "es"] as const) {
		await page.goto(`/${locale}/account#organizations`);
		await page.reload();
		const organizations = page.getByRole("tabpanel");
		await expect(
			organizations.getByRole("link", { name: new RegExp(organizationName) }),
		).toBeVisible();
		await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
		const securityTab = page.getByRole("tab", {
			name: locale === "en" ? "Security" : "Seguridad",
			exact: true,
		});
		await securityTab.click();
		const challengeTitle =
			locale === "en" ? "Confirm your identity" : "Confirma tu identidad";
		await expect(
			page.getByRole("tabpanel").getByRole("heading", { name: challengeTitle }),
		).toHaveCount(0);
		await expect(page.getByRole("tabpanel")).toContainText(
			locale === "en"
				? "No passkeys added yet."
				: "Todavía no has añadido claves de acceso.",
		);
		if (locale === "en") {
			const name = page.getByLabel("Passkey name", { exact: true });
			await name.fill("Draft passkey");
			const add = page.getByRole("button", { name: "Add a passkey" });
			await add.click();
			const challenge = page.getByRole("dialog", {
				name: "Confirm your identity",
			});
			await expect(challenge).toBeVisible();
			await page.keyboard.press("Escape");
			await expect(challenge).not.toBeVisible();
			await expect(add).toBeFocused();
			await expect(name).toHaveValue("Draft passkey");
			await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
		}
		const sessionsTab = page.getByRole("tab", {
			name: locale === "en" ? "Sessions" : "Sesiones",
			exact: true,
		});
		await sessionsTab.click();
		const sessions = page.getByRole("tabpanel");
		const verify = sessions.getByRole("button", {
			name:
				locale === "en"
					? "Verify to view sessions"
					: "Verifica tu identidad para ver las sesiones",
			exact: true,
		});
		const challenge = page.getByRole("dialog", { name: challengeTitle });
		await expect(verify).toBeVisible();
		await expect(challenge).toBeHidden();
		await expect(sessions.getByRole("listitem")).toHaveCount(0);
		await verify.click();
		await expect(challenge).toBeVisible();
		await challenge.screenshot({
			animations: "disabled",
			path: testInfo.outputPath(`identity-methods-${locale}.png`),
		});
		await page.keyboard.press("Escape");
		await expect(challenge).not.toBeVisible();
		await expect(verify).toBeFocused();
		await expect(sessionsTab).toHaveAttribute("aria-selected", "true");
		await expect(page).toHaveURL(/#sessions$/);
	}
	await page.goto("/en/account#sessions");
	await page.getByRole("button", { name: "Verify to view sessions" }).click();
	const challenge = page.getByRole("dialog", { name: "Confirm your identity" });
	await challenge.getByRole("button", { name: "Use your password" }).click();
	const password = challenge.getByLabel("Password", { exact: true });
	await expect(password).toBeFocused();
	const desktopViewport = page.viewportSize();
	await page.setViewportSize({ width: 320, height: 600 });
	await page.emulateMedia({ colorScheme: "dark" });
	await expect(
		challenge.getByRole("button", { name: "Verify" }),
	).toBeInViewport();
	await expect
		.poll(async () => (await challenge.boundingBox())?.width)
		.toBeLessThanOrEqual(288);
	expect(
		await challenge.evaluate(
			(dialog) => dialog.scrollWidth <= dialog.clientWidth,
		),
	).toBe(true);
	await challenge.screenshot({
		animations: "disabled",
		path: testInfo.outputPath("identity-password-mobile-dark.png"),
	});
	await password.fill("Browser test password 2026!");
	await password.press("Enter");
	await expect(challenge).not.toBeVisible();
	const panel = page.getByRole("tabpanel");
	await expect(panel.getByRole("heading", { name: "Sessions" })).toBeFocused();
	if (desktopViewport) await page.setViewportSize(desktopViewport);
	await page.emulateMedia({ colorScheme: null });
	await expect(panel.getByRole("listitem")).toHaveCount(1);
	await expect(
		panel.getByRole("button", { name: "Verify to view sessions" }),
	).toHaveCount(0);
	expect(
		(await (await page.request.get("/api/auth/get-session")).json()).session.id,
	).toBe(sessionId);
	await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
	await page.screenshot({
		path: testInfo.outputPath("account-settings-recovered.png"),
		fullPage: true,
	});
});

test("unexpected account loading failures remain visible and can be retried", async ({
	page,
}) => {
	await dashboardSignUp(
		page,
		`account-load-retry-${randomUUID().slice(0, 8)}@example.test`,
	);
	await page.route("**/api/auth/list-sessions", (route) =>
		route.fulfill({ status: 503, json: { error: "Identity unavailable" } }),
	);
	await page.reload();
	await expect(page.getByRole("main").getByRole("alert")).toContainText(
		"We could not load your account settings.",
	);
	await page.unroute("**/api/auth/list-sessions");
	await page.getByRole("button", { name: "Try again", exact: true }).click();
	await page.getByRole("tab", { name: "Sessions", exact: true }).click();
	await expect(page.getByRole("tabpanel").getByRole("listitem")).toHaveCount(1);
	await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("account tabs show one section, support keyboard navigation and preserve drafts and deep links", async ({
	page,
}) => {
	await dashboardSignUp(
		page,
		`account-tabs-${randomUUID().slice(0, 8)}@example.test`,
	);
	for (const locale of ["en", "es"] as const) {
		await page.setViewportSize(
			locale === "en"
				? { width: 1440, height: 1000 }
				: { width: 390, height: 844 },
		);
		await page.goto(`/${locale}/account`);
		const names =
			locale === "en"
				? [
						"Account identity",
						"Language & region",
						"Organizations",
						"Privacy",
						"Security",
						"Sessions",
					]
				: [
						"Identidad de la cuenta",
						"Idioma y región",
						"Organizaciones",
						"Privacidad",
						"Seguridad",
						"Sesiones",
					];
		const tabs = page.getByRole("tab");
		await expect(tabs).toHaveText(names);
		const expectSection = async (index: number) => {
			await expect(page.getByRole("tabpanel")).toHaveCount(1);
			await expect(
				page.getByRole("tabpanel", { name: names[index], exact: true }),
			).toBeVisible();
			await expect(page.getByRole("tab", { selected: true })).toHaveText(
				names[index],
			);
		};
		await expectSection(0);
		for (const index of [1, 2, 3, 4, 5, 0]) {
			await tabs.nth(index).click();
			await expectSection(index);
		}
		await tabs.first().press("ArrowLeft");
		await expectSection(5);
		await expect(tabs.last()).toBeFocused();
		await tabs.last().press("ArrowRight");
		await expectSection(0);
		await tabs.first().press("End");
		await expectSection(5);
		await tabs.last().press("Home");
		await expectSection(0);
		await tabs.first().press("ArrowRight");
		await expectSection(1);
		await tabs.nth(1).press("ArrowRight");
		await expectSection(2);
		await expect(tabs.nth(2)).toBeFocused();
		await tabs.nth(2).press("Tab");
		const create = page.getByRole("button", {
			name: locale === "en" ? "New organization" : "Nueva organización",
			exact: true,
		});
		await expect(create).toBeFocused();
		await create.press("Enter");
		await expect(page.locator("#account-organization-name")).toBeFocused();
		const organizationName = page.locator("#account-organization-name");
		const urlName = page.locator("#account-organization-slug");
		await organizationName.fill("É");
		await expect(urlName).toHaveValue("e-organization");
		await organizationName.fill("Équipe & Studio");
		await expect(urlName).toHaveValue("equipe-studio");
		await organizationName.press("Tab");
		await expect(urlName).toBeFocused();
		await urlName.fill("my-studio");
		await organizationName.fill("Unfinished organization");
		await expect(urlName).toHaveValue("my-studio");
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await expect(create).toBeFocused();
		await tabs.nth(3).click();
		await tabs.nth(2).click();
		await create.click();
		await expect(organizationName).toHaveValue("Unfinished organization");
		await expect(urlName).toHaveValue("my-studio");
		await page.reload();
		await expectSection(2);
		await page.goto(`/${locale}/account#privacy`);
		await expectSection(3);
		await page.reload();
		await expectSection(3);
		await page.goto(`/${locale}/account#security`);
		await expectSection(4);
		await page.goto(`/${locale}/account#sessions`);
		await expectSection(5);
		await page.goto(`/${locale}/account#reauthenticate`);
		await expectSection(4);
		await expect(page.locator("#reauthenticate")).toHaveCount(0);
		await page.goto(`/${locale}/account#organizations`);
		await expectSection(2);
		await page.reload();
		await expectSection(2);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
	}
});

test("account preferences persist and apply the selected language and time zone", async ({
	page,
}) => {
	await dashboardSignUp(
		page,
		`account-region-${randomUUID().slice(0, 8)}@example.test`,
	);
	const sidebar = page.locator("#dashboard-sidebar");
	await expect(sidebar.getByLabel("Language", { exact: true })).toHaveCount(0);
	await page
		.getByRole("tab", { name: "Language & region", exact: true })
		.click();
	await expect(page).toHaveURL(/#language-region$/);
	await expect(page.getByLabel("Language", { exact: true })).toHaveValue("en");
	const timeZone = page.getByRole("combobox", {
		name: "Time zone",
		exact: true,
	});
	await expect(timeZone).toHaveValue("UTC");
	await timeZone.fill("No matching region");
	await expect(
		page.getByText("No matching time zones.", { exact: true }),
	).toBeVisible();
	await timeZone.press("Escape");
	await expect(timeZone).toHaveValue("UTC");
	await timeZone.fill("Los Angeles");
	const option = page.getByRole("option", {
		name: "America/Los Angeles",
		exact: true,
	});
	await expect(option).toBeVisible();
	await timeZone.press("ArrowDown");
	await timeZone.press("Enter");
	await expect(timeZone).toHaveValue("America/Los Angeles");
	await page.getByRole("button", { name: "Save preferences" }).click();
	await expect(page.getByRole("status")).toContainText("Preferences saved.");
	await page.getByRole("tab", { name: "Sessions", exact: true }).click();
	const sessionTime = page.locator("#sessions time").first();
	const instant = await sessionTime.getAttribute("datetime");
	expect(instant).toBeTruthy();
	const date = new Date(instant ?? "");
	const format = (zone: string) =>
		new Intl.DateTimeFormat("en", {
			timeZone: zone,
			dateStyle: "medium",
			timeStyle: "short",
		}).format(date);
	await expect(sessionTime).toHaveText(format("America/Los_Angeles"));
	expect(format("America/Los_Angeles")).not.toBe(format("UTC"));

	await page
		.getByRole("tab", { name: "Language & region", exact: true })
		.click();
	await page.getByLabel("Language", { exact: true }).selectOption("es");
	await page.getByRole("button", { name: "Save preferences" }).click();
	await expect(page).toHaveURL(/\/es\/account#language-region$/);
	await page.reload();
	await expect(page.getByLabel("Idioma", { exact: true })).toHaveValue("es");
	await expect(
		page.getByRole("combobox", { name: "Zona horaria", exact: true }),
	).toHaveValue("America/Los Angeles");
	await expect(sidebar.getByLabel("Idioma", { exact: true })).toHaveCount(0);
	const entry = await page.request.get("/", { maxRedirects: 0 });
	expect(entry.headers().location).toBe("/es");
	expect(entry.headers()["cache-control"]).toContain("no-store");
	await page.goto("/");
	await expect(page).toHaveURL(/\/es\/account$/);
});

test("organization creation retains values and its operation key after a committed response is lost", async ({
	page,
}, testInfo) => {
	const id = randomUUID().slice(0, 8);
	await dashboardSignUp(page, `account-retry-${id}@example.test`);
	await page.getByRole("tab", { name: "Organizations", exact: true }).click();
	await page
		.getByRole("button", { name: "New organization", exact: true })
		.click();
	const dialog = page.getByRole("dialog", { name: "New organization" });
	const form = dialog.locator("form");
	const submit = dialog.getByRole("button", {
		name: "Create organization",
		exact: true,
	});
	await submit.click();
	await expect(dialog.getByRole("alert")).toHaveCount(2);
	await dialog
		.getByLabel("Organization name", { exact: true })
		.fill(`Retry studio ${id}`);
	await expect(dialog.getByLabel("URL name", { exact: true })).toHaveValue(
		`retry-studio-${id}`,
	);
	await expect(dialog.getByRole("alert")).toHaveCount(0);

	const requests: Array<{ operationKey: string }> = [];
	let releaseResponse = () => {};
	const pendingResponse = new Promise<void>((resolve) => {
		releaseResponse = resolve;
	});
	await page.route("**/api/rpc/organizations/create", async (route) => {
		const body = route.request().postDataJSON();
		requests.push(body.json ?? body);
		const response = await route.fetch();
		expect(response.status()).toBe(200);
		if (requests.length === 1) {
			await pendingResponse;
			// The real service has committed; only delivery to the browser is lost.
			await route.abort("failed");
		} else {
			await route.fulfill({ response });
		}
	});
	try {
		await submit.click();
		await expect(form).toHaveAttribute("aria-busy", "true");
		await expect(form.locator("button[type=submit]")).toBeDisabled();
		await page.keyboard.press("Escape");
		await expect(dialog).toBeVisible();
		await expect.poll(() => requests.length).toBe(1);
		await form.evaluate((element) => {
			(element as HTMLFormElement).requestSubmit();
		});
		await expect(form).toHaveAttribute("aria-busy", "true");
		expect(requests).toHaveLength(1);
	} finally {
		releaseResponse();
	}
	await expect(dialog.getByRole("alert")).toHaveText(
		"Couldn’t complete the action. Try again.",
	);
	await expect(dialog).toBeVisible();
	await expect(
		dialog.getByLabel("Organization name", { exact: true }),
	).toHaveValue(`Retry studio ${id}`);
	await expect(dialog.getByLabel("URL name", { exact: true })).toHaveValue(
		`retry-studio-${id}`,
	);
	await page.screenshot({
		path: testInfo.outputPath("account-create-retry.png"),
		fullPage: true,
	});
	const committed = await page.request.get("/api/v1/organizations");
	expect(committed.status()).toBe(200);
	const existing = (await committed.json()).filter(
		(item: { slug: string }) => item.slug === `retry-studio-${id}`,
	);
	expect(existing).toHaveLength(1);
	await submit.click();
	await expect(page).toHaveURL(
		new RegExp(`/en/organizations/${existing[0].id}$`),
	);
	expect(requests).toHaveLength(2);
	expect(requests[0].operationKey).toBeTruthy();
	expect(requests[1].operationKey).toBe(requests[0].operationKey);
	const afterRetry = await page.request.get("/api/v1/organizations");
	expect(
		(await afterRetry.json()).filter(
			(item: { slug: string }) => item.slug === `retry-studio-${id}`,
		),
	).toHaveLength(1);
});

test("session revocation confirms consequences, keeps the current session and signs out another device", async ({
	page,
	browser,
}) => {
	const email = `account-sessions-${randomUUID().slice(0, 8)}@example.test`;
	await dashboardSignUp(page, email);
	const otherContext = await browser.newContext();
	const other = await otherContext.newPage();
	try {
		await other.goto("/en/account");
		await other.getByLabel("Email", { exact: true }).fill(email);
		await other
			.getByLabel("Password", { exact: true })
			.fill("Browser test password 2026!");
		await other.getByRole("button", { name: "Sign in", exact: true }).click();
		await expect(
			other.getByRole("heading", { name: "Your account", exact: true }),
		).toBeVisible();
		await page.reload();
		await page.getByRole("tab", { name: "Sessions", exact: true }).click();
		const sessions = page.getByRole("tabpanel", {
			name: "Sessions",
			exact: true,
		});
		await expect(sessions.getByRole("listitem")).toHaveCount(2);
		const revoke = sessions.getByRole("button", {
			name: "Sign out other sessions",
			exact: true,
		});
		page.once("dialog", async (dialog) => {
			expect(dialog.message()).toContain("This session will stay signed in");
			await dialog.dismiss();
		});
		await revoke.click();
		await expect(sessions.getByRole("listitem")).toHaveCount(2);
		await other.reload();
		await expect(
			other.getByRole("heading", { name: "Your account", exact: true }),
		).toBeVisible();
		page.once("dialog", (dialog) => dialog.accept());
		await revoke.click();
		await expect(sessions.getByRole("listitem")).toHaveCount(1);
		await expect(sessions).toContainText(
			"You are not signed in anywhere else.",
		);
		await expect(
			page.getByRole("heading", { name: "Your account", exact: true }),
		).toBeVisible();
		await other.reload();
		await expect(
			other.getByRole("heading", { name: "Welcome back", exact: true }),
		).toBeVisible();
		async function signBackIn(target: typeof page) {
			await target.getByLabel("Email", { exact: true }).fill(email);
			await target
				.getByLabel("Password", { exact: true })
				.fill("Browser test password 2026!");
			await target
				.getByRole("button", { name: "Sign in", exact: true })
				.click();
			await expect(
				target.getByRole("heading", { name: "Your account", exact: true }),
			).toBeVisible();
		}

		await signBackIn(other);
		await ageSessionAssurance(page);
		await page.reload();
		const verify = sessions.getByRole("button", {
			name: "Verify to view sessions",
		});
		await expect(verify).toBeVisible();
		await expect(sessions.getByRole("listitem")).toHaveCount(0);
		await sessions
			.getByRole("button", { name: "Sign out", exact: true })
			.click();
		await expect(page).toHaveURL(/\/en\/account$/);
		await expect(
			page.getByRole("heading", { name: "Welcome back" }),
		).toBeVisible();
		expect((await page.request.get("/api/auth/get-session")).status()).toBe(
			401,
		);
		await other.reload();
		await expect(
			other.getByRole("heading", { name: "Your account" }),
		).toBeVisible();

		await signBackIn(page);
		await ageSessionAssurance(page);
		await page.getByRole("tab", { name: "Sessions", exact: true }).click();
		await expect(verify).toBeVisible();
		await expect(sessions.getByRole("listitem")).toHaveCount(0);
		page.once("dialog", async (dialog) => {
			expect(dialog.message()).toContain("including this one");
			await dialog.accept();
		});
		await sessions
			.getByRole("button", { name: "Sign out of all sessions", exact: true })
			.click();
		await expect(page).toHaveURL(/\/en\/account$/);
		await expect(
			page.getByRole("heading", { name: "Welcome back" }),
		).toBeVisible();
		expect((await page.request.get("/api/auth/get-session")).status()).toBe(
			401,
		);
		expect((await other.request.get("/api/auth/get-session")).status()).toBe(
			401,
		);
		await other.reload();
		await expect(
			other.getByRole("heading", { name: "Welcome back" }),
		).toBeVisible();
	} finally {
		await otherContext.close();
	}
});
