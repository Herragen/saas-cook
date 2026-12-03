import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
	dashboardSignUp,
	emailLink,
	seedSeatCapacity,
} from "./dashboard-helpers";

test("organization tabs, retry keys, sensitive denial, and localized member acceptance use real services", async ({
	page,
	browser,
}, testInfo) => {
	test.setTimeout(120_000);
	const id = randomUUID().slice(0, 8);
	const ownerEmail = `org-dashboard-owner-${id}@example.test`;
	const memberEmail = `org-dashboard-member-${id}@example.test`;
	const canceledEmail = `org-dashboard-canceled-${id}@example.test`;
	await dashboardSignUp(page, ownerEmail);
	await page.getByRole("tab", { name: "Organizations", exact: true }).click();
	await page
		.getByRole("button", { name: "New organization", exact: true })
		.click();
	await page
		.getByLabel("Organization name", { exact: true })
		.fill(`Studio ${id}`);
	await page.getByLabel("URL name", { exact: true }).fill(`studio-${id}`);
	await page
		.getByRole("button", { name: "Create organization", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: `Studio ${id}`, exact: true }),
	).toBeVisible();
	const organizationId = new URL(page.url()).pathname.split("/").at(-1);
	if (!organizationId) throw new Error("Organization ID missing");
	const endpoint = `/api/v1/organizations/${organizationId}`;
	const origin = new URL(page.url()).origin;
	const originalPath = new URL(page.url()).pathname;
	expect((await (await page.request.get(endpoint)).json()).seats).toEqual({
		occupied: 1,
		capacity: 1,
	});
	await expect(page.getByText("1/1", { exact: true })).toBeVisible();
	await expect(
		page.getByText("Adjust seat capacity", { exact: true }),
	).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Refresh", exact: true }),
	).toHaveCount(0);
	// A customer owner cannot use the retired capacity command.
	const deniedCapacity = await page.request.post(`${endpoint}/commands`, {
		headers: { Origin: origin },
		data: {
			command: { action: "capacity", capacity: 5, operationKey: randomUUID() },
		},
	});
	expect(deniedCapacity.status()).toBe(422);
	expect((await (await page.request.get(endpoint)).json()).seats).toEqual({
		occupied: 1,
		capacity: 1,
	});
	await seedSeatCapacity(organizationId, 5);
	const membersTab = page.getByRole("tab", { name: "Members", exact: true });
	const identityTab = page.getByRole("tab", {
		name: "Organization identity",
		exact: true,
	});
	const identity = page.getByRole("tabpanel", {
		name: "Organization identity",
	});
	await expect(page.getByLabel("Organization display name")).toBeHidden();
	await membersTab.focus();
	await page.keyboard.press("ArrowLeft");
	await expect(identityTab).toBeFocused();
	await expect(identityTab).toHaveAttribute("aria-selected", "true");
	await expect(page).toHaveURL(/#identity$/);
	const displayName = identity.getByLabel("Organization display name");
	await expect(displayName).toHaveValue(`Studio ${id}`);
	await displayName.fill(" ");
	await identity
		.getByRole("button", { name: "Save organization name" })
		.click();
	await expect(identity.getByRole("alert")).toContainText("Enter a name");
	await displayName.fill(`Renamed studio ${id}`);
	await identity
		.getByRole("button", { name: "Save organization name" })
		.click();
	await expect(identity.getByRole("status")).toContainText(/saved/i);
	await expect(
		page.getByRole("heading", { name: `Renamed studio ${id}`, exact: true }),
	).toBeVisible();
	await expect(
		page.locator("#dashboard-organization option:checked"),
	).toHaveText(`Renamed studio ${id}`);
	const branding = identity.getByRole("region", { name: "Branding" });
	const primary = branding.getByLabel("Primary color", { exact: true });
	const secondary = branding.getByLabel("Secondary color", { exact: true });
	const accent = branding.getByLabel("Accent color", { exact: true });
	const saveColors = branding.getByRole("button", {
		name: "Save brand colors",
	});
	await expect(primary).toHaveValue("");
	await primary.fill("blue");
	await secondary.fill("#557799");
	await accent.fill("#f0b429");
	await saveColors.click();
	await expect(branding.getByRole("alert")).toContainText(
		"six-digit hex color",
	);
	await branding
		.getByLabel("Choose Primary color", { exact: true })
		.fill("#2547ab");
	await expect(primary).toHaveValue("#2547ab");
	await saveColors.click();
	await expect(branding.getByRole("status")).toContainText(/saved/i);

	await page.reload();
	await expect(identityTab).toHaveAttribute("aria-selected", "true");
	await expect(displayName).toHaveValue(`Renamed studio ${id}`);
	await expect(primary).toHaveValue("#2547ab");
	await expect(secondary).toHaveValue("#557799");
	await expect(accent).toHaveValue("#f0b429");
	await membersTab.click();
	await expect(page.getByText("1/5", { exact: true })).toBeVisible();
	expect(new URL(page.url()).pathname).toBe(originalPath);
	const renamed = await (await page.request.get(endpoint)).json();
	expect(renamed.organization.slug).toBe(`studio-${id}`);
	expect(renamed.branding).toEqual({
		primaryColor: "#2547ab",
		secondaryColor: "#557799",
		accentColor: "#f0b429",
		version: 1,
	});
	expect(renamed.seats).toEqual({ occupied: 1, capacity: 5 });

	await page
		.getByLabel(`Manage member: ${ownerEmail}`, { exact: true })
		.click();
	const ownerMessage = page.getByText(
		"An owner’s role cannot be changed. Transfer ownership to another member first.",
	);
	await expect(ownerMessage).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Deactivate", exact: true }),
	).toBeHidden();
	await expect(
		page.getByRole("button", { name: "Save role", exact: true }),
	).toBeHidden();
	const ownerRow = page.getByRole("listitem").filter({ has: ownerMessage });
	await expect(ownerRow.getByRole("combobox")).toHaveCount(0);
	for (const [role, status] of [
		["member", "active"],
		["owner", "inactive"],
	]) {
		const denied = await page.request.post(`${endpoint}/commands`, {
			headers: { Origin: origin },
			data: {
				command: {
					action: "membership",
					membershipId: renamed.membership.id,
					role,
					status,
					billable: true,
					operationKey: randomUUID(),
				},
			},
		});
		expect(denied.status()).toBe(412);
		expect(await denied.json()).toMatchObject({
			message: "OWNER_TRANSFER_REQUIRED",
		});
	}
	await page.screenshot({
		path: testInfo.outputPath("organization-owner-transfer-required.png"),
		fullPage: true,
	});
	expect(
		(await (await page.request.get(endpoint)).json()).membership,
	).toMatchObject({ role: "owner", status: "active" });

	await page.getByRole("tab", { name: "Members", exact: true }).focus();
	await page.keyboard.press("ArrowRight");
	await expect(
		page.getByRole("tab", { name: "Invitations", exact: true }),
	).toBeFocused();
	await expect(
		page.getByRole("tab", { name: "Invitations", exact: true }),
	).toHaveAttribute("aria-selected", "true");
	await page
		.getByRole("button", { name: "Invite member", exact: true })
		.click();
	await expect(
		page
			.getByRole("tabpanel", { name: "Invitations", exact: true })
			.getByRole("alert"),
	).toContainText("Enter a valid email address");
	await page.getByLabel("Email", { exact: true }).fill(canceledEmail);
	await page
		.getByRole("button", { name: "Invite member", exact: true })
		.click();
	await expect(page.getByRole("status")).toContainText("Saved");
	await page.getByLabel("Email", { exact: true }).fill(memberEmail);
	const keys: string[] = [];
	let cancellationKey = "";
	await page.route("**/api/rpc/organizations/command", async (route) => {
		const body = route.request().postDataJSON();
		const command = (body.json ?? body).command;
		if (command.action !== "invite") {
			if (command.action === "cancelInvitation")
				cancellationKey = command.operationKey;
			await route.continue();
			return;
		}
		keys.push(command.operationKey);
		if (keys.length === 1) {
			// The real server commits; the browser loses only the response.
			const response = await route.fetch();
			expect(response.status()).toBe(200);
			await route.abort("failed");
		} else await route.continue();
	});
	await page
		.getByRole("button", { name: "Invite member", exact: true })
		.click();
	await expect(page.getByRole("status")).toContainText(
		"Your changes have been kept",
	);
	await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
		memberEmail,
	);
	const confirmation = page.getByRole("dialog");
	// A separate successful action must leave the original submission retryable.
	await page
		.getByRole("listitem")
		.filter({ hasText: canceledEmail })
		.getByRole("button", { name: "Cancel", exact: true })
		.click();
	await confirmation
		.getByRole("button", { name: "Confirm change", exact: true })
		.click();
	await expect(page.getByRole("status")).toContainText("Saved");
	await expect(
		page.getByRole("listitem").filter({ hasText: canceledEmail }),
	).toContainText("Canceled");
	expect(cancellationKey).not.toBe(keys[0]);
	await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
		memberEmail,
	);
	await page
		.getByRole("button", { name: "Invite member", exact: true })
		.click();
	await expect(page.getByRole("status")).toContainText("Saved");
	expect(keys).toHaveLength(2);
	expect(keys[0]).toBe(keys[1]);
	const snapshot = await (await page.request.get(endpoint)).json();
	expect(
		snapshot.invitations.filter(
			(invite: { email: string }) => invite.email === memberEmail,
		),
	).toHaveLength(1);

	await page.getByRole("tab", { name: "Security", exact: true }).click();
	await page
		.getByLabel("Require MFA for every member", { exact: true })
		.check();
	await page
		.getByRole("button", { name: "Save security policy", exact: true })
		.click();
	await confirmation
		.getByRole("button", { name: "Confirm change", exact: true })
		.click();
	const challenge = page.getByRole("dialog", { name: "Confirm your identity" });
	await expect(challenge).toContainText("recent multi-factor authentication");
	await page.keyboard.press("Escape");
	await expect(challenge).not.toBeVisible();
	expect(
		(await (await page.request.get(endpoint)).json()).organization
			.securityPolicy.requireMfa,
	).toBe(false);
	await confirmation
		.getByRole("button", { name: "Cancel", exact: true })
		.click();
	await expect(
		page.getByLabel("Require MFA for every member", { exact: true }),
	).toBeChecked();

	const memberContext = await browser.newContext();
	const member = await memberContext.newPage();
	try {
		await dashboardSignUp(member, memberEmail);
		const invite = await emailLink(
			memberEmail,
			/https?:\/\/[^\s<]+\/en\/organizations\/[a-f0-9-]+\?invite=[A-Za-z0-9_-]+/,
		);
		await member.goto(invite);
		await expect(
			member.getByRole("heading", {
				name: "Accept your organization invitation",
				exact: true,
			}),
		).toBeVisible();
		await expect(member).not.toHaveURL(/invite=/);
		await member.goto(invite.replace("/en/", "/es/"));
		await expect(
			member.getByRole("heading", {
				name: "Aceptar invitación a la organización",
				exact: true,
			}),
		).toBeVisible();
		await expect(member).not.toHaveURL(/invite=/);
		await member.getByRole("button", { name: "Aceptar", exact: true }).click();
		await expect(
			member.getByRole("heading", {
				name: `Renamed studio ${id}`,
				exact: true,
			}),
		).toBeVisible();
		await expect(
			member.getByRole("heading", { name: "Tu membresía", exact: true }),
		).toBeVisible();
		await expect(member.getByRole("tab")).toHaveText([
			"Miembros",
			"Privacidad",
		]);
		await expect(
			member.getByRole("tab", { name: "Miembros", selected: true }),
		).toBeVisible();
		expect((await member.request.get(`${endpoint}/summary`)).status()).toBe(
			200,
		);
		expect((await member.request.get(endpoint)).status()).toBe(403);
		await member.goto(new URL("#identity", member.url()).href);
		await expect(
			member.getByRole("tab", { name: "Miembros", selected: true }),
		).toBeVisible();
		await expect(
			member.getByLabel("Nombre visible de la organización"),
		).toHaveCount(0);
		expect(
			(
				await member.request.post(`${endpoint}/commands`, {
					headers: { Origin: origin },
					data: {
						command: {
							action: "rename",
							name: "Unauthorized",
							operationKey: randomUUID(),
						},
					},
				})
			).status(),
		).toBe(403);
		await member.screenshot({
			path: testInfo.outputPath("organization-spanish-member.png"),
			fullPage: true,
		});
		await member.getByRole("tab", { name: "Privacidad", exact: true }).click();
		const privacy = member.getByRole("tabpanel", { name: "Privacidad" });
		await expect(privacy).toBeVisible();
		await expect(
			privacy.getByLabel("Permitir analítica opcional de esta organización"),
		).toHaveCount(0);
		await expect(
			privacy.getByRole("button", {
				name: "Preparar solicitud de eliminación",
			}),
		).toBeDisabled();
		await page.getByRole("tab", { name: "Privacy", exact: true }).click();
		await page
			.getByRole("button", { name: "Prepare deletion request" })
			.click();
		await expect(
			page.getByRole("tabpanel", { name: "Privacy" }).getByRole("alert"),
		).toContainText("The organization still has other active members.");
	} finally {
		await memberContext.close();
	}
});
