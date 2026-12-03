import type { Pool, PoolClient } from "pg";
import { initializeJournal } from "./journal";
import { modelHash, safeIdentifier } from "./model";
import { initializeOperatorPublication } from "./platform/schema";
import { initializeRecovery } from "./recovery";

export type AuthorizationBackend = "rbac" | "openfga";

export interface Publication {
	backend: AuthorizationBackend;
	generation: string;
	installationId: string;
	bindingId: string;
	epoch: string;
	storeId: string | null;
	modelId: string | null;
	modelHash: string;
}
/**
 * Apply additive, idempotent control-schema upgrades without changing installation readiness.
 * @param pool - Connection pool for the schema owner.
 * @param colocated - Use the application migrator and grant restricted runtime reads in the application database.
 * @throws If the connected role is incorrect or the schema update fails.
 */
export async function initializeControlStore(
	pool: Pool,
	colocated = false,
): Promise<void> {
	const client = await pool.connect();
	try {
		const role = await client.query("SELECT current_user");
		const expectedRole = colocated
			? "saas_cook_migrator"
			: "saas_cook_control_admin";
		if (role.rows[0].current_user !== expectedRole)
			throw new Error("Dedicated control schema owner required");
		await client.query("BEGIN");
		await client.query("SELECT pg_advisory_xact_lock(1849202602)");
		await client.query(`CREATE SCHEMA IF NOT EXISTS control;
      REVOKE ALL ON SCHEMA control FROM PUBLIC;
      CREATE TABLE IF NOT EXISTS control.installations (
        installation_id uuid PRIMARY KEY, binding_id uuid NOT NULL, epoch uuid NOT NULL,
        state text NOT NULL CHECK (state IN ('initializing','ready','recovery_required')),
        store_id text, model_id text, model_hash text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), ready_at timestamptz,
        CHECK (state <> 'ready' OR (store_id IS NOT NULL AND model_id IS NOT NULL AND ready_at IS NOT NULL))
      );
      CREATE TABLE IF NOT EXISTS control.security_events (
        id uuid PRIMARY KEY, installation_id uuid NOT NULL REFERENCES control.installations,
        epoch uuid NOT NULL, action text NOT NULL, evidence_reference text NOT NULL,
        occurred_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS control.operator_approvals (
        nonce uuid PRIMARY KEY, installation_id uuid NOT NULL REFERENCES control.installations,
        epoch uuid NOT NULL, payload_hash text NOT NULL, claims jsonb NOT NULL,
        state text NOT NULL CHECK (state IN ('pending','completed')),
        result jsonb, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz
      );
      CREATE TABLE IF NOT EXISTS control.model_upgrades (
        installation_id uuid NOT NULL REFERENCES control.installations,
        epoch uuid NOT NULL, from_model_id text NOT NULL, from_model_hash text NOT NULL,
        to_model_id text NOT NULL, to_model_hash text NOT NULL,
        completed_at timestamptz,
        PRIMARY KEY (installation_id,to_model_hash)
      );
      -- The predecessor allowed only one upgrade per installation. Preserve its
      -- receipt while allowing a subsequent independently recorded publication.
      DO $migration$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='control.model_upgrades'::regclass AND contype='p' AND cardinality(conkey)=1) THEN
          ALTER TABLE control.model_upgrades DROP CONSTRAINT model_upgrades_pkey;
          ALTER TABLE control.model_upgrades ADD PRIMARY KEY (installation_id,to_model_hash);
        END IF;
      END $migration$;`);
		await client.query(`ALTER TABLE control.installations ADD COLUMN IF NOT EXISTS backend text NOT NULL DEFAULT 'openfga' CHECK (backend IN ('rbac','openfga'));
      ALTER TABLE control.installations ADD COLUMN IF NOT EXISTS authorization_generation bigint NOT NULL DEFAULT 1 CHECK (authorization_generation>0);
      ALTER TABLE control.installations DROP CONSTRAINT IF EXISTS installations_check;
      ALTER TABLE control.installations ADD CONSTRAINT installations_check CHECK (state <> 'ready' OR (ready_at IS NOT NULL AND ((backend='rbac' AND store_id IS NULL AND model_id IS NULL) OR (backend='openfga' AND store_id IS NOT NULL AND model_id IS NOT NULL))));`);
		await client.query(`ALTER TABLE control.installations DROP CONSTRAINT IF EXISTS installations_state_check;
 ALTER TABLE control.installations ADD CONSTRAINT installations_state_check CHECK (state IN ('initializing','ready','recovery_required','switching'));
 CREATE TABLE IF NOT EXISTS control.backend_switches (
 installation_id uuid NOT NULL REFERENCES control.installations, generation bigint NOT NULL,
 to_backend text NOT NULL CHECK (to_backend IN ('rbac','openfga')), source jsonb NOT NULL,target jsonb NOT NULL,
 isolation_evidence text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),completed_at timestamptz,
 PRIMARY KEY(installation_id,generation));
 ALTER TABLE control.backend_switches ADD COLUMN IF NOT EXISTS aborted_at timestamptz;
 DROP INDEX IF EXISTS control.backend_switches_pending;
 CREATE UNIQUE INDEX backend_switches_pending ON control.backend_switches(installation_id) WHERE completed_at IS NULL AND aborted_at IS NULL;`);
		await initializeOperatorPublication(client);
		await initializeJournal(client);
		await initializeRecovery(client);
		if (colocated) {
			await client.query(`
				GRANT USAGE ON SCHEMA control TO saas_cook_web, saas_cook_worker;
				GRANT SELECT ON control.installations, control.analytics_subjects, control.analytics_attempts
					TO saas_cook_web, saas_cook_worker;
			`);
		} else {
			await client.query(`
				GRANT USAGE ON SCHEMA control TO saas_cook_control_reader;
				GRANT SELECT ON control.installations, control.backend_switches, control.operator_publications,
					control.analytics_subjects, control.analytics_attempts, control.journal_heads,
					control.deletion_journal, control.recovery_runs TO saas_cook_control_reader;
			`);
		}
		await client.query(`
			DO $grants$ BEGIN
				IF NOT ${colocated} OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname='saas_cook_journal_writer') THEN
					GRANT USAGE ON SCHEMA control TO saas_cook_journal_writer;
					GRANT EXECUTE ON FUNCTION control.register_analytics(uuid,text,text,uuid),
						control.begin_analytics(uuid,text,text,uuid,uuid), control.settle_analytics(uuid,uuid),
						control.append_deletion(uuid,text,text) TO saas_cook_journal_writer;
				END IF;
			END $grants$;
		`);
		await client.query("COMMIT");
	} catch (error) {
		await client.query("ROLLBACK").catch(() => {});
		throw error;
	} finally {
		client.release();
	}
}
/**
 * Read the independent ready policy binding for an installation.
 * @param controlPool - Restricted reader connection, or a privileged command connection.
 * @param installationId - Installation UUID; never inferred from a browser preference.
 * @param expectedBackend - Optional process configuration; mismatches fail closed.
 * @returns The current backend, generation and recovery binding; throws if unready or incompatible.
 */
export async function getPublication(
	controlPool: Pool | PoolClient,
	installationId: string,
	expectedBackend?: AuthorizationBackend,
): Promise<Publication> {
	safeIdentifier(installationId);
	const result = await controlPool.query(
		`SELECT installation_id AS "installationId", binding_id AS "bindingId", epoch, backend, authorization_generation::text AS generation,
    store_id AS "storeId", model_id AS "modelId", model_hash AS "modelHash"
    FROM control.installations WHERE installation_id=$1 AND state='ready'`,
		[installationId],
	);
	const state = result.rows[0] as Publication | undefined;
	if (
		!state ||
		state.modelHash !== modelHash ||
		!["rbac", "openfga"].includes(state.backend) ||
		(expectedBackend !== undefined && state.backend !== expectedBackend) ||
		(state.backend === "openfga"
			? !state.modelId || !state.storeId
			: state.modelId !== null || state.storeId !== null)
	)
		throw new Error("Independent authorization readiness required");
	return state;
}
/** Verify the application connection belongs to the independent epoch and authorization generation; throw on mismatch. */
export async function assertBinding(
	client: PoolClient,
	publication: Pick<Publication, "installationId" | "bindingId" | "epoch"> &
		Partial<Publication>,
): Promise<void> {
	const binding = await client.query(
		`SELECT 1 FROM foundation.installation
    WHERE installation_id=$1 AND binding_id=$2 AND recovery_epoch=$3 AND ($4::text IS NULL OR backend=$4) AND ($5::bigint IS NULL OR authorization_generation=$5)`,
		[
			publication.installationId,
			publication.bindingId,
			publication.epoch,
			publication.backend ?? null,
			publication.generation ?? null,
		],
	);
	if (binding.rowCount !== 1)
		throw new Error("Application database requires recovery revalidation");
}
