import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
	type AuthorizationBackend,
	assertBinding,
	getPublication,
	type Publication,
} from "./control";
import { fgaRequest, publishModel, validateModel } from "./fga";
import { modelHash } from "./model";

async function verifySources(app: PoolClient, state: Publication) {
	await assertBinding(app, state);
	const invalid = await app.query(
		`SELECT 1 FROM tenancy.organizations o
 LEFT JOIN tenancy.authorization_revisions r ON r.organization_id=o.id
 WHERE r.organization_id IS NULL OR NOT r.ready OR r.desired_revision<>r.applied_revision
 OR r.evaluation_mode<>$1 OR r.recovery_epoch<>$2 OR r.model_hash<>$3
 OR r.store_id IS DISTINCT FROM $4::text OR r.model_id IS DISTINCT FROM $5::text LIMIT 1`,
		[
			state.backend === "rbac" ? "rbac-v1" : "contextual-v1",
			state.epoch,
			modelHash,
			state.storeId,
			state.modelId,
		],
	);
	if (invalid.rowCount)
		throw new Error("Current sources require recovery or model upgrade");
}

/**
 * Switch an intact, ready installation between policy-equivalent evaluators.
 * @param options - Dedicated command pools, target backend, optional expected source backend,
 * OpenFGA URL and process-isolation reference. A colocated control store uses the migrator role.
 * Dry runs never write.
 * @returns Current/target generation. Retries resume the recorded transition or confirm its active generation.
 * Failures after closure keep serving closed until cutover completes.
 * Operators must stop and isolate all prior application/worker versions before executing a non-dry run.
 * Recovery, policy mismatch and unfinished model upgrades are rejected; credentials/grants are preserved.
 */
export async function switchAuthorization(options: {
	applicationPool: Pool;
	controlPool: Pool;
	colocatedControl?: boolean;
	installationId: string;
	to: AuthorizationBackend;
	backend?: AuthorizationBackend;
	openfgaUrl?: string;
	dryRun?: boolean;
	isolationEvidence?: string;
}): Promise<{
	backend: AuthorizationBackend;
	generation: string;
	dryRun: boolean;
}> {
	if (!["rbac", "openfga"].includes(options.to))
		throw new Error("Unsupported authorization backend");
	if (
		!options.dryRun &&
		!/^[\x21-\x7e]{8,240}$/.test(options.isolationEvidence ?? "")
	)
		throw new Error("Process isolation evidence required");
	const control = await options.controlPool.connect();
	let app: PoolClient;
	try {
		app = await options.applicationPool.connect();
	} catch (error) {
		control.release();
		throw error;
	}
	try {
		if (
			(await control.query("SELECT current_user")).rows[0].current_user !==
				(options.colocatedControl
					? "saas_cook_migrator"
					: "saas_cook_control_admin") ||
			(await app.query("SELECT current_user")).rows[0].current_user !==
				"saas_cook_migrator"
		)
			throw new Error("Dedicated switch command roles required");
		await control.query("SET lock_timeout='5s'");
		await app.query("SET lock_timeout='5s'");
		await app.query("SET statement_timeout='30s'");
		await control.query("SELECT pg_advisory_lock(hashtextextended($1,0))", [
			`installation:${options.installationId}`,
		]);
		const unfinished = await control.query(
			"SELECT 1 FROM control.model_upgrades WHERE installation_id=$1 AND completed_at IS NULL",
			[options.installationId],
		);
		if (unfinished.rowCount)
			throw new Error("Complete model upgrade before switching backends");
		let receipt = (
			await control.query(
				"SELECT * FROM control.backend_switches WHERE installation_id=$1 AND completed_at IS NULL AND aborted_at IS NULL",
				[options.installationId],
			)
		).rows[0];
		const current = (
			await control.query(
				"SELECT * FROM control.installations WHERE installation_id=$1",
				[options.installationId],
			)
		).rows[0];
		if (!current || !["ready", "switching"].includes(current.state))
			throw new Error(
				"Ready installation or matching interrupted switch required",
			);
		let from: Publication, target: Publication;
		if (receipt) {
			from = receipt.source;
			target = receipt.target;
			if (
				current.state !== "switching" ||
				current.epoch !== from.epoch ||
				current.binding_id !== from.bindingId ||
				String(current.authorization_generation) !== from.generation ||
				current.backend !== from.backend ||
				current.store_id !== from.storeId ||
				current.model_id !== from.modelId ||
				current.model_hash !== from.modelHash ||
				receipt.to_backend !== options.to ||
				target.modelHash !== modelHash ||
				(options.backend !== undefined && options.backend !== from.backend)
			)
				throw new Error(
					"Interrupted switch does not match current binding or requested target",
				);
		} else {
			from = await getPublication(control, options.installationId);
			if (options.backend !== undefined && options.backend !== from.backend) {
				const completedRetry =
					from.backend === options.to &&
					(
						await control.query(
							`SELECT 1 FROM control.backend_switches
 WHERE installation_id=$1 AND generation=$2 AND to_backend=$3
 AND completed_at IS NOT NULL AND aborted_at IS NULL
 AND source->>'backend'=$4 AND target=$5::jsonb`,
							[
								from.installationId,
								from.generation,
								from.backend,
								options.backend,
								JSON.stringify(from),
							],
						)
					).rowCount === 1;
				if (!completedRetry)
					throw new Error("Independent authorization readiness required");
			}
			target = {
				...from,
				backend: options.to,
				generation: (BigInt(from.generation) + 1n).toString(),
				storeId: null,
				modelId: null,
			};
		}
		// This global fence drains tenant work and prevents new source commits through application cutover.
		await app.query("SELECT pg_advisory_lock(1849202603)");
		const local = (
			await app.query(
				"SELECT backend,authorization_generation::text AS generation FROM foundation.installation",
			)
		).rows[0];
		if (
			receipt &&
			local?.generation === target.generation &&
			local.backend === target.backend
		)
			await verifySources(app, target);
		else await verifySources(app, from);
		if (from.backend === options.to && !receipt)
			return {
				backend: from.backend,
				generation: from.generation,
				dryRun: options.dryRun === true,
			};
		if (options.to === "openfga") {
			if (!options.openfgaUrl)
				throw new Error("OpenFGA URL required for target backend");
			if (options.dryRun) {
				// Validate the service without creating a store or mutating publication.
				await fgaRequest(
					options.openfgaUrl,
					"/stores?page_size=1",
					undefined,
					"GET",
				);
			} else {
				if (!target.storeId)
					target.storeId = (
						await fgaRequest<{ id: string }>(options.openfgaUrl, "/stores", {
							name: `switch-${options.installationId}`,
						})
					).id;
				if (!target.modelId)
					target.modelId = await publishModel(
						options.openfgaUrl,
						target.storeId,
					);
				await validateModel(options.openfgaUrl, target.storeId, target.modelId);
			}
		}
		if (options.dryRun)
			return {
				backend: target.backend,
				generation: target.generation,
				dryRun: true,
			};
		if (!receipt) {
			await control.query("BEGIN");
			receipt = (
				await control.query(
					"INSERT INTO control.backend_switches(installation_id,generation,to_backend,source,target,isolation_evidence) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
					[
						options.installationId,
						target.generation,
						options.to,
						JSON.stringify(from),
						JSON.stringify(target),
						options.isolationEvidence,
					],
				)
			).rows[0];
			const closed = await control.query(
				"UPDATE control.installations SET state='switching',ready_at=NULL WHERE installation_id=$1 AND state='ready' AND authorization_generation=$2 AND epoch=$3 RETURNING installation_id",
				[options.installationId, from.generation, from.epoch],
			);
			if (closed.rowCount !== 1)
				throw new Error("Independent publication changed");
			await control.query(
				"INSERT INTO control.security_events(id,installation_id,epoch,action,evidence_reference) VALUES($1,$2,$3,'authorization.switch_begin',$4)",
				[
					randomUUID(),
					options.installationId,
					from.epoch,
					options.isolationEvidence,
				],
			);
			await control.query("COMMIT");
		}
		await app.query("BEGIN");
		// On resume, either the whole application transaction committed or none of it did.
		if (local?.generation !== target.generation) {
			await verifySources(app, from);
			await app.query(
				"UPDATE tenancy.authorization_revisions SET evaluation_mode=$1,store_id=$2,model_id=$3,desired_revision=desired_revision+1,applied_revision=desired_revision+1,updated_at=clock_timestamp()",
				[
					target.backend === "rbac" ? "rbac-v1" : "contextual-v1",
					target.storeId,
					target.modelId,
				],
			);
			await app.query(
				"UPDATE foundation.installation SET backend=$1,authorization_generation=$2",
				[target.backend, target.generation],
			);
		}
		await verifySources(app, target);
		await app.query("COMMIT");
		await control.query("BEGIN");
		await control.query(
			"UPDATE control.installations SET backend=$2,authorization_generation=$3,store_id=$4,model_id=$5,state='ready',ready_at=clock_timestamp() WHERE installation_id=$1 AND state='switching'",
			[
				options.installationId,
				target.backend,
				target.generation,
				target.storeId,
				target.modelId,
			],
		);
		await control.query(
			"UPDATE control.backend_switches SET completed_at=clock_timestamp() WHERE installation_id=$1 AND generation=$2",
			[options.installationId, target.generation],
		);
		await control.query(
			"INSERT INTO control.security_events(id,installation_id,epoch,action,evidence_reference) VALUES($1,$2,$3,'authorization.switch_completed',$4)",
			[
				randomUUID(),
				options.installationId,
				target.epoch,
				options.isolationEvidence,
			],
		);
		await control.query("COMMIT");
		return {
			backend: target.backend,
			generation: target.generation,
			dryRun: false,
		};
	} catch (error) {
		await app.query("ROLLBACK").catch(() => {});
		await control.query("ROLLBACK").catch(() => {});
		throw error;
	} finally {
		await app.query("SELECT pg_advisory_unlock(1849202603)").catch(() => {});
		await control
			.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [
				`installation:${options.installationId}`,
			])
			.catch(() => {});
		app.release();
		control.release();
	}
}
