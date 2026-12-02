import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { resourceFixture } from "../../../scripts/phase3/fixture";
import { withTenantTransaction } from "../../db/src/tenancy";
import { getPublication } from "./control";
import { createAuthorizationService } from "./index";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
	vi.restoreAllMocks();
	for (const action of cleanup.splice(0).reverse()) await action();
});

it("bootstraps RBAC and exercises sharing, lists, revocation and isolation without HTTP", async () => {
	const network = vi
		.spyOn(globalThis, "fetch")
		.mockRejectedValue(new Error("No OpenFGA available"));
	const f = await resourceFixture({ backend: "rbac" });
	cleanup.push(f.cleanup);
	const state = await getPublication(
		f.reader,
		f.installation.env.INSTALLATION_ID,
		"rbac",
	);
	expect(state).toMatchObject({
		backend: "rbac",
		generation: "1",
		storeId: null,
		modelId: null,
	});
	const owner = await f.user(),
		member = await f.user(),
		outsider = await f.user();
	const org = (await f.organization(owner)).id;
	const membership = await f.member(owner, org, member);
	const project = await f.resources.createProject(owner, org, {
		name: "RBAC",
		slug: "rbac",
		primaryDomain: "rbac.example.test",
		operationKey: randomUUID(),
	});
	await expect(
		f.resources.getProject(member, org, { id: project.id }),
	).rejects.toThrow();
	const grant = await f.resources.grant(owner, org, {
		resourceId: project.id,
		subject: { kind: "membership", id: membership },
		relation: "viewer",
		operationKey: randomUUID(),
	});
	await expect(
		f.resources.getProject(member, org, { id: project.id }),
	).resolves.toMatchObject({ id: project.id });
	await expect(
		f.resources.getProject(outsider, org, { id: project.id }),
	).rejects.toThrow();
	const wrongMode = createAuthorizationService({
		controlPool: f.reader,
		installationId: state.installationId,
		backend: "openfga",
		openfgaUrl: "http://127.0.0.1:1",
	});
	await expect(
		withTenantTransaction(f.web, org, [member.userId], false, (c) =>
			wrongMode.authorizeResource(
				c,
				member,
				org,
				{ type: "project", id: project.id },
				"read",
			),
		),
	).rejects.toThrow("readiness");
	await f.app.query("DELETE FROM tenancy.resource_grants WHERE id=$1", [
		grant.id,
	]);
	await expect(
		f.resources.getProject(member, org, { id: project.id }),
	).rejects.toThrow();
	expect(network).not.toHaveBeenCalled();
});
