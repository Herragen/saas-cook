import { describe, expect, it } from "vitest";
import type {
	ContextGrant,
	Permission,
	ResourcePermission,
	Role,
} from "./model";
import { evaluateRbac } from "./rbac";

describe("fixed scoped RBAC policy", () => {
	it("uses distinct organization administration, ownership and billing roles", () => {
		const cases: Array<[Role, Permission[]]> = [
			["owner", ["read", "manage", "transfer", "billing"]],
			["admin", ["read", "manage"]],
			["member", ["read"]],
			["billing", ["read", "billing"]],
		];
		for (const [role, allowed] of cases)
			for (const permission of [
				"read",
				"manage",
				"transfer",
				"billing",
			] as const) {
				expect(
					evaluateRbac({
						kind: "organization",
						input: {
							organizationId: "org",
							epoch: "epoch",
							actorId: "actor",
							role,
						},
						permission,
					}),
				).toBe(allowed.includes(permission));
			}
	});
	it("combines scoped roles with denial precedence and the administration exception", () => {
		const cases: Array<[ContextGrant["relation"][], ResourcePermission[]]> = [
			[[], []],
			[["viewer"], ["read"]],
			[["editor"], ["read", "update"]],
			[["manager"], ["read", "update", "manage", "share", "delete", "restore"]],
			[
				["viewer", "editor"],
				["read", "update"],
			],
			[["manager", "denied"], []],
		];
		for (const role of ["owner", "admin", "member", "billing"] as const)
			for (const [relations, expected] of cases)
				for (const permission of [
					"read",
					"update",
					"manage",
					"share",
					"delete",
					"restore",
				] as const) {
					const input = {
						organizationId: "org",
						epoch: "epoch",
						actorId: "actor",
						actorType: "user" as const,
						role,
						creator: role !== "billing",
						target: { type: "project" as const, id: "project" },
						grants: relations.map((relation) => ({
							resourceId: "project",
							relation,
						})),
					};
					expect(evaluateRbac({ kind: "resource", input, permission })).toBe(
						role === "owner" ||
							role === "admin" ||
							expected.includes(permission),
					);
				}
	});
	it("requires team membership for ordinary team reads", () => {
		for (const role of ["owner", "admin", "member", "billing"] as const)
			for (const teamMember of [true, false])
				for (const permission of ["read", "manage"] as const) {
					expect(
						evaluateRbac({
							kind: "organization",
							input: {
								organizationId: "org",
								epoch: "epoch",
								actorId: "actor",
								role,
								teamId: "team",
								teamMember,
							},
							permission,
						}),
					).toBe(
						role === "owner" ||
							role === "admin" ||
							(permission === "read" && teamMember),
					);
				}
	});
});
