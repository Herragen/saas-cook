import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { readDashboardFeatures } from "@saas-cook/config/server";
import {
	type CustomerFixtureEnv,
	customerFixtureRuntime,
} from "../../packages/testing/src/example-customers/fixture";

import { dashboardSignUp, emailLink } from "./dashboard-helpers";

test("privacy settings recover from loading failures, persist preferences and guide safe deletion", async ({
	page,
	baseURL,
}, info) => {
	const runtime = customerFixtureRuntime(
		process.env as CustomerFixtureEnv,
		baseURL ?? "http://localhost:3102",
	);
	try {
		const owner = await runtime.human(`privacy-${randomUUID()}@example.test`);
		const org = await runtime.tenancy.createOrganization(owner.actor, {
			name: "Privacy studio",
			slug: `privacy-${randomUUID()}`,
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
		await page.route(
			"**/api/rpc/notifications/preferences**",
			(route) => route.fulfill({ status: 503, body: "Unavailable" }),
			{ times: 1 },
		);
		await page.route(
			"**/api/rpc/analytics/preferences**",
			(route) => route.fulfill({ status: 503, body: "Unavailable" }),
			{ times: 1 },
		);
		await page.goto("/en/privacy");
		await expect(page).toHaveURL(/\/en\/account#privacy$/);
		await expect(
			page.getByRole("tab", { name: "Privacy", selected: true }),
		).toBeVisible();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"Your account",
		);
		const notifications = page.getByRole("region", {
			name: "Optional notifications",
			exact: true,
		});
		const analytics = page.getByRole("region", {
			name: "Product analytics",
			exact: true,
		});
		await expect(
			notifications
				.getByRole("status")
				.filter({ hasText: "could not be loaded" }),
		).toBeVisible();
		await notifications.getByRole("button", { name: "Try again" }).click();
		await analytics.getByRole("button", { name: "Try again" }).click();
		const email = notifications.getByRole("checkbox", {
			name: "Email when data jobs finish",
			exact: true,
		});
		const initialEmail = await email.isChecked();
		await email.focus();
		await page.keyboard.press("Space");
		await expect(email).toBeChecked({ checked: !initialEmail });
		await expect(notifications.getByRole("status")).toContainText(
			"Operation completed",
		);
		const analyticsChoice = analytics.getByRole("checkbox", {
			name: "Allow optional product analytics",
			exact: true,
		});
		const initialAnalytics = await analyticsChoice.isChecked();
		await analyticsChoice.click();
		await expect(analyticsChoice).toBeChecked({ checked: !initialAnalytics });
		await expect(analytics.getByRole("status")).toContainText(
			"Operation completed",
		);
		await page.reload();
		await expect(email).toBeChecked({ checked: !initialEmail });
		await expect(analyticsChoice).toBeChecked({ checked: !initialAnalytics });
		const exported = page.waitForEvent("download");
		await page.getByRole("button", { name: "Export my account data" }).click();
		expect((await exported).suggestedFilename()).toBeTruthy();
		const deletion = page.getByRole("region", {
			name: "Delete my account",
			exact: true,
		});
		const prepare = deletion.getByRole("button", {
			name: "Prepare deletion request",
		});
		await expect(prepare).toBeDisabled();

		await runtime.identityPool.query(
			"UPDATE identity.session SET authenticated_at=now()-interval '6 minutes' WHERE id=$1",
			[owner.actor.sessionId],
		);
		await deletion.getByRole("button", { name: "Check ownership" }).focus();
		await page.keyboard.press("Enter");
		const challenge = page.getByRole("dialog", {
			name: "Confirm your identity",
		});
		await challenge
			.getByRole("button", { name: "Send a sign-in link" })
			.click();
		const continueButton = challenge.getByRole("button", {
			name: "Continue after confirming",
		});
		await continueButton.click();
		await expect(challenge.getByRole("alert")).toContainText(
			"Verification failed",
		);
		const link = await emailLink(owner.actor.email);
		const emailTab = await page.context().newPage();
		try {
			await emailTab.goto(link);
			await emailTab
				.getByRole("button", { name: "Confirm", exact: true })
				.click();
			await expect(
				emailTab.getByRole("heading", { name: "Your account" }),
			).toBeVisible();
		} finally {
			await emailTab.close();
		}
		await continueButton.click();
		await expect(challenge).not.toBeVisible();
		await expect(deletion).toContainText("Needs successor or deletion");
		await expect(prepare).toBeDisabled();
		await page.getByRole("tab", { name: "Security", exact: true }).click();
		await page.getByRole("tab", { name: "Privacy", exact: true }).click();
		await expect(deletion).toContainText("Needs successor or deletion");
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.screenshot({
			path: info.outputPath("privacy-account-desktop.png"),
			fullPage: true,
		});
		await page.goto(`/en/organizations/${org.id}`);
		await page.getByRole("tab", { name: "Ownership", exact: true }).focus();
		await page.keyboard.press("ArrowRight");
		await expect(
			page.getByRole("tab", { name: "Privacy", selected: true }),
		).toBeFocused();
		await expect(page).toHaveURL(`/en/organizations/${org.id}#privacy`);
		const organizationAnalytics = page.getByRole("checkbox", {
			name: "Allow optional analytics for this organization",
		});
		await expect(organizationAnalytics).toBeChecked();
		await organizationAnalytics.click();
		await expect(organizationAnalytics).not.toBeChecked();
		await page.route("**/api/rpc/organizations/get", (route) =>
			route.fulfill({ status: 503, body: "Management snapshot unavailable" }),
		);
		await page.reload();
		await expect(
			page.getByText(
				"We couldn’t load the organization’s management details. Try again.",
			),
		).toBeVisible();
		await expect(
			page.getByRole("tab", { name: "Privacy", selected: true }),
		).toBeVisible();
		await expect(organizationAnalytics).toBeVisible();
		await expect(organizationAnalytics).not.toBeChecked();

		await page
			.getByRole("button", { name: "Prepare deletion request" })
			.click();
		const confirmation = page.getByRole("region", {
			name: "Review your deletion request",
		});
		await expect(confirmation).toBeFocused();
		const confirm = confirmation.getByRole("button", {
			name: "Confirm deletion",
			exact: true,
		});
		await expect(confirm).toBeDisabled();
		await confirmation.getByRole("checkbox").click();
		await expect(confirm).toBeEnabled();
		await confirmation.getByRole("button", { name: "Cancel request" }).click();
		await expect(
			page.getByRole("button", { name: "Prepare deletion request" }),
		).toBeFocused();
		await page.setViewportSize({ width: 390, height: 844 });
		await page.emulateMedia({ colorScheme: "dark" });
		await page.goto(`/es/organizations/${org.id}/privacy`);
		await expect(page).toHaveURL(`/es/organizations/${org.id}#privacy`);
		await expect(
			page.getByRole("tab", { name: "Privacidad", selected: true }),
		).toBeVisible();
		const organizationExport = page.getByRole("link", {
			name: "Exportar datos",
		});
		if (!readDashboardFeatures().data) {
			await expect(organizationExport).toHaveCount(0);
		} else {
			await expect(organizationExport).toHaveAttribute(
				"href",
				`/es/organizations/${org.id}/data`,
			);
		}
		await page
			.getByRole("button", { name: "Preparar solicitud de eliminación" })
			.click();
		await expect(
			page.getByRole("region", { name: "Revisa tu solicitud de eliminación" }),
		).toBeFocused();
		await expect(
			page.getByRole("button", { name: "Confirmar eliminación", exact: true }),
		).toBeDisabled();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.screenshot({
			path: info.outputPath("privacy-confirmation-mobile-es.png"),
			fullPage: true,
		});
		await page.getByRole("button", { name: "Cancelar solicitud" }).click();
	} finally {
		await runtime.close();
	}
});

test("privacy reauthenticates in place and returns to explicit deletion confirmation", async ({
	page,
	baseURL,
}) => {
	const runtime = customerFixtureRuntime(
		process.env as CustomerFixtureEnv,
		baseURL ?? "http://localhost:3102",
	);
	try {
		await dashboardSignUp(page, `privacy-step-up-${randomUUID()}@example.test`);
		const { user, session } = await (
			await page.request.get("/api/auth/get-session")
		).json();
		const ageVerification = () =>
			runtime.identityPool.query(
				"UPDATE identity.session SET authenticated_at=now()-interval '6 minutes' WHERE id=$1",
				[session.id],
			);
		const challenge = page.getByRole("dialog", {
			name: "Confirm your identity",
		});
		const verifyPassword = async (password: string) => {
			await challenge
				.getByRole("button", { name: "Use your password" })
				.click();
			await challenge.getByLabel("Password", { exact: true }).fill(password);
			await challenge
				.getByRole("button", { name: "Verify", exact: true })
				.click();
		};

		await page.getByRole("tab", { name: "Privacy" }).click();
		const check = page.getByRole("button", { name: "Check ownership" });
		await ageVerification();
		await check.focus();
		await page.keyboard.press("Enter");
		await expect(challenge).toBeVisible();
		await verifyPassword("Incorrect password");
		await expect(challenge.getByRole("alert")).toContainText(
			"Verification failed",
		);
		await page.keyboard.press("Escape");
		await expect(challenge).not.toBeVisible();
		await expect(check).toBeFocused();
		await expect(
			page.getByRole("button", { name: "Prepare deletion request" }),
		).toBeDisabled();
		await check.click();
		await verifyPassword("Browser test password 2026!");
		await expect(challenge).not.toBeVisible();
		await expect(
			page.getByText("No ownership blockers.", { exact: false }),
		).toBeVisible();

		const response = await page.request.post("/api/v1/organizations", {
			headers: { Origin: runtime.origin },
			data: {
				name: "Reauthentication studio",
				slug: `privacy-${randomUUID()}`,
				operationKey: randomUUID(),
			},
		});
		expect(response.ok()).toBe(true);
		const org = await response.json();
		await page.goto(`/en/organizations/${org.id}#privacy`);
		const prepare = page.getByRole("button", {
			name: "Prepare deletion request",
		});
		await expect(prepare).toBeVisible();
		await ageVerification();
		await prepare.click();
		await verifyPassword("Browser test password 2026!");
		await expect(
			page.getByRole("heading", { name: "Review your deletion request" }),
		).toBeVisible();
		const confirm = page.getByRole("button", {
			name: "Confirm deletion",
			exact: true,
		});
		await expect(confirm).toBeDisabled();
		await page.getByRole("checkbox", { name: /I understand/ }).check();
		await ageVerification();
		await confirm.click();
		await verifyPassword("Browser test password 2026!");
		await expect(challenge).not.toBeVisible();
		await expect(confirm).toBeFocused();
		await expect(
			page.getByRole("checkbox", { name: /I understand/ }),
		).toBeChecked();
		expect(
			(await (await page.request.get(`/api/v1/organizations/${org.id}`)).json())
				.organization.status,
		).toBe("active");
		expect(
			(await (await page.request.get("/api/auth/get-session")).json()).user.id,
		).toBe(user.id);
		await confirm.click();
		await expect(page).toHaveURL(/\/en\/deletion#/);
		const organizations = await page.request.get("/api/v1/organizations");
		expect(organizations.ok()).toBe(true);
		expect(await organizations.json()).not.toEqual(
			expect.arrayContaining([expect.objectContaining({ id: org.id })]),
		);
		expect(
			(await (await page.request.get("/api/auth/get-session")).json()).user.id,
		).toBe(user.id);
	} finally {
		await runtime.close();
	}
});
