import { randomUUID } from "node:crypto";
import { createOperatorIdentity } from "@saas-cook/auth/operator";
import { checkOperator, operatorPublication } from "@saas-cook/authz/platform";
import {
	organizationCapacityInput,
	organizationCapacityOutput,
	organizationLookupInput,
	organizationLookupOutput,
} from "@saas-cook/backoffice-contracts";
import { backofficeConfig } from "@saas-cook/config/backoffice";
import { Pool, type PoolClient } from "pg";
import { createOrganizationDirectory } from "./directory";

/** Composes only restricted BO pools. Call close during graceful shutdown; no customer identity/runtime is instantiated. */
export function createBackofficeRuntime(env: NodeJS.ProcessEnv = process.env) {
	const config = backofficeConfig(env);
	const pool = (url: string) =>
		new Pool({
			connectionString: url,
			max: 4,
			connectionTimeoutMillis: 2000,
			statement_timeout: 2000,
			lock_timeout: 250,
			idle_in_transaction_session_timeout: 5000,
		});
	const identityPool = pool(config.BACKOFFICE_IDENTITY_DATABASE_URL),
		queryPool = pool(config.BACKOFFICE_DATABASE_URL),
		controlPool = pool(config.CONTROL_DATABASE_URL);
	const identity = createOperatorIdentity({
		pool: identityPool,
		origin: config.BACKOFFICE_ORIGIN,
		secret: config.BACKOFFICE_AUTH_SECRET,
		publication: (c) =>
			operatorPublication(controlPool, c, config.INSTALLATION_ID),
	});
	async function withOrganization<T>(
		request: Request,
		input: { organizationId: string; caseReference: string },
		action: "organization.read" | "organization.capacity",
		work: (client: PoolClient) => Promise<T>,
	) {
		const { organizationId, caseReference } = input;
		const administer = action === "organization.capacity";
		let actorId: string | null = null;
		try {
			return await identity.withSession(
				request,
				async (session) => {
					actorId = session.userId;
					const c = await queryPool.connect();
					try {
						await c.query("BEGIN");
						await c.query("SELECT pg_advisory_xact_lock_shared(1849202603)");
						await c.query("SELECT pg_advisory_xact_lock_shared(1849202610)");
						const publication = () =>
							operatorPublication(controlPool, c, config.INSTALLATION_ID);
						const state = await publication();
						if (session.epoch !== state.epoch) throw new Error("Denied");
						const scope = [
							organizationId,
							session.userId,
							state.epoch,
							config.BACKOFFICE_ENVIRONMENT,
						];
						await c.query(
							"SELECT set_config('backoffice.organization_id',$1,true), set_config('backoffice.operator_id',$2,true), set_config('backoffice.epoch',$3,true), set_config('backoffice.environment',$4,true)",
							scope,
						);
						const grant = (
							await c.query(
								`SELECT expires_at::text FROM backoffice.grants WHERE organization_id=$1 AND user_id=$2 AND epoch=$3 AND environment=$4 AND expires_at>clock_timestamp() AND (NOT $5 OR can_administer) ORDER BY expires_at DESC LIMIT 1`,
								[...scope, administer],
							)
						).rows[0];
						if (!grant) throw new Error("Denied");
						await c.query(
							"SELECT set_config('backoffice.expires_at',least($1::timestamptz,$2::timestamptz)::text,true)",
							[session.expiresAt, grant.expires_at],
						);
						if (!administer) {
							await c.query(
								"SELECT pg_advisory_xact_lock_shared(hashtextextended('organization:'||$1,0))",
								[organizationId],
							);
						}
						await checkOperator(config.OPENFGA_API_URL, state, {
							operatorId: session.userId,
							organizationId,
							installationId: config.INSTALLATION_ID,
							environment: config.BACKOFFICE_ENVIRONMENT,
							permission: administer ? "administrator" : "reader",
						});
						const result = await work(c);
						if (JSON.stringify(await publication()) !== JSON.stringify(state))
							throw new Error("Publication changed");
						const { rows } = await c.query<{ current: boolean }>(
							"SELECT current_setting('backoffice.expires_at')::timestamptz > clock_timestamp() AS current",
						);
						if (rows[0]?.current !== true)
							throw new Error("Authorization expired");
						await c.query("COMMIT");
						return result;
					} catch (error) {
						await c.query("ROLLBACK");
						throw error;
					} finally {
						c.release();
					}
				},
				administer,
			);
		} catch (cause) {
			await queryPool.query(
				"INSERT INTO backoffice.audit_events(id,actor_id,action,target_id,case_reference,outcome) VALUES($1,$2,$3,$4,$5,'denied')",
				[randomUUID(), actorId, action, organizationId, caseReference],
			);
			throw new Error("Organization unavailable", { cause });
		}
	}
	return {
		identity,
		directory: createOrganizationDirectory({
			config,
			identity,
			queryPool,
			controlPool,
		}),
		/** Audits one exact-ID metadata disclosure before returning bytes; missing and unauthorized IDs share a denial. */
		async lookup(request: Request, raw: unknown) {
			const input = organizationLookupInput.parse(raw);
			return withOrganization(
				request,
				input,
				"organization.read",
				async (c) => {
					const row = (
						await c.query(
							"SELECT * FROM backoffice.organization_metadata($1)",
							[input.organizationId],
						)
					).rows[0];
					if (!row) throw new Error("Denied");
					const auditReference = randomUUID();
					const result = organizationLookupOutput.parse({
						id: row.id,
						name: row.name,
						lifecycle: row.lifecycle,
						seats: { occupied: row.occupied, capacity: row.capacity },
						sourceTimestamp: row.source_timestamp.toISOString(),
						auditReference,
					});
					await c.query(
						"INSERT INTO backoffice.audit_events(id,actor_id,action,target_id,case_reference,outcome,epoch) VALUES($1,current_setting('backoffice.operator_id'),'organization.read',$2,$3,'allowed',current_setting('backoffice.epoch')::uuid)",
						[auditReference, input.organizationId, input.caseReference],
					);
					return result;
				},
			);
		},
		/**
		 * Applies the local seat ceiling for a verified, exact-organization staff administrator.
		 * The request supplies the isolated staff session. The input contains the target, capacity,
		 * case reference and retry key. Returns the committed audit reference, or throws on denial
		 * or when the requested capacity conflicts with current state.
		 */
		async setSeatCapacity(request: Request, raw: unknown) {
			const input = organizationCapacityInput.parse(raw);
			return withOrganization(
				request,
				input,
				"organization.capacity",
				async (c) => {
					const { rows } = await c.query<{ audit_reference: string }>(
						"SELECT backoffice.set_seat_capacity($1,$2,$3,$4,$5) AS audit_reference",
						[
							input.organizationId,
							input.capacity,
							input.operationKey,
							input.caseReference,
							randomUUID(),
						],
					);
					return organizationCapacityOutput.parse({
						ok: true,
						auditReference: rows[0]?.audit_reference,
					});
				},
			);
		},
		/** Checks actual roles, schema and independent publication without returning customer data. */
		async ready() {
			for (const [p, role] of [
				[identityPool, "saas_cook_bo_identity"],
				[queryPool, "saas_cook_bo_query"],
				[controlPool, "saas_cook_control_reader"],
			] as const) {
				const r = (
					await p.query(
						"SELECT current_user,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user",
					)
				).rows[0];
				if (r.current_user !== role || r.rolsuper || r.rolbypassrls)
					throw new Error("Restricted runtime role required");
			}
			const c = await queryPool.connect();
			try {
				const publication = await operatorPublication(
					controlPool,
					c,
					config.INSTALLATION_ID,
				);
				await checkOperator(config.OPENFGA_API_URL, publication, {
					operatorId: "readiness",
					organizationId: "readiness",
					installationId: config.INSTALLATION_ID,
					environment: config.BACKOFFICE_ENVIRONMENT,
				});
				await c.query("SELECT backoffice.assert_directory_compatibility()");
				await c.query("SELECT id FROM backoffice.grants LIMIT 0");
			} finally {
				c.release();
			}
		},
		/** Releases all pools after admission has stopped. */
		async close() {
			await Promise.all([
				identityPool.end(),
				queryPool.end(),
				controlPool.end(),
			]);
		},
	};
}
