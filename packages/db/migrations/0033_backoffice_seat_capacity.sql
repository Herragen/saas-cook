ALTER TABLE "backoffice"."audit_events" ADD COLUMN "operation_key" text;--> statement-breakpoint
ALTER TABLE "backoffice"."audit_events" ADD COLUMN "seat_capacity" integer;--> statement-breakpoint
ALTER TABLE "backoffice"."grants" ADD COLUMN "can_administer" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "operator_capacity_receipt" ON "backoffice"."audit_events" USING btree ("epoch","actor_id","target_id","operation_key") WHERE "backoffice"."audit_events"."operation_key" IS NOT NULL;--> statement-breakpoint
-- Customer membership transitions still maintain occupancy. Provider
-- reconciliation retains its separate worker authority over paid capacity.
REVOKE UPDATE ON tenancy.seat_capacities FROM saas_cook_web;
GRANT UPDATE(occupied) ON tenancy.seat_capacities TO saas_cook_web;
-- Only the fixed mutation below can add a capacity receipt through the BO role.
REVOKE INSERT ON backoffice.audit_events FROM saas_cook_bo_query;
GRANT INSERT(id,actor_id,action,target_id,case_reference,outcome,epoch)
 ON backoffice.audit_events TO saas_cook_bo_query;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION backoffice.guard_read_expiry() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.action IN ('organization.read','organization.directory','organization.capacity') AND NEW.outcome='allowed' AND
 (nullif(current_setting('backoffice.expires_at',true),'') IS NULL OR
 current_setting('backoffice.expires_at')::timestamptz <= clock_timestamp()) THEN
  RAISE EXCEPTION 'Operator authorization expired';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
-- The runtime verifies the staff session and pinned OpenFGA permission.
-- The fixed SQL capability independently enforces the exact, current admin grant.
CREATE FUNCTION backoffice.set_seat_capacity(
 target uuid, new_capacity integer, operation text, case_ref text, audit_id uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 actor text := nullif(current_setting('backoffice.operator_id',true),'');
 grant_epoch uuid := nullif(current_setting('backoffice.epoch',true),'')::uuid;
 grant_environment text := current_setting('backoffice.environment',true);
 deadline timestamptz := nullif(current_setting('backoffice.expires_at',true),'')::timestamptz;
 receipt backoffice.audit_events%ROWTYPE;
BEGIN
 IF target IS NULL OR target::text IS DISTINCT FROM current_setting('backoffice.organization_id',true)
 OR new_capacity IS NULL OR new_capacity NOT BETWEEN 0 AND 100000
 OR operation IS NULL OR length(operation) NOT BETWEEN 8 AND 120
 OR case_ref IS NULL OR case_ref !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$'
 OR audit_id IS NULL THEN
  RAISE EXCEPTION 'Invalid capacity command';
 END IF;
 PERFORM pg_advisory_xact_lock_shared(1849202603);
 PERFORM pg_advisory_xact_lock_shared(1849202610);
 PERFORM pg_advisory_xact_lock(hashtextextended('organization:'||target::text,0));
 IF deadline IS NULL OR deadline <= clock_timestamp() OR NOT EXISTS (
  SELECT 1 FROM backoffice.grants
  WHERE user_id=actor AND organization_id=target AND epoch=grant_epoch
    AND environment=grant_environment AND can_administer AND expires_at>=deadline
 ) THEN
  RAISE EXCEPTION 'Operator authorization denied';
 END IF;
 PERFORM 1 FROM tenancy.organizations WHERE id=target AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Organization unavailable'; END IF;
 SELECT * INTO receipt FROM backoffice.audit_events
 WHERE epoch=grant_epoch AND actor_id=actor AND target_id=target AND operation_key=operation;
 IF FOUND THEN
  IF receipt.seat_capacity IS DISTINCT FROM new_capacity OR receipt.case_reference IS DISTINCT FROM case_ref THEN
   RAISE EXCEPTION 'Capacity operation key reused' USING ERRCODE='23505';
  END IF;
  RETURN receipt.id;
 END IF;
 UPDATE tenancy.seat_capacities
 SET capacity=new_capacity, policy_version=policy_version+1
 WHERE organization_id=target AND occupied<=new_capacity
 AND NOT EXISTS(SELECT 1 FROM tenancy.billing_accounts WHERE organization_id=target);
 IF NOT FOUND THEN RAISE EXCEPTION 'Capacity unavailable' USING ERRCODE='23514'; END IF;
 INSERT INTO tenancy.audit_events(id,organization_id,actor_id,action,target_id,changes,request_id)
 VALUES(audit_id,target,actor,'seats.capacity_changed',target::text,jsonb_build_object('capacity',new_capacity),audit_id);
 INSERT INTO tenancy.outbox_events(id,organization_id,type,payload)
 VALUES(audit_id,target,'seats.capacity_changed',jsonb_build_object('targetId',target,'capacity',new_capacity));
 INSERT INTO backoffice.audit_events(id,actor_id,action,target_id,case_reference,outcome,epoch,operation_key,seat_capacity)
 VALUES(audit_id,actor,'organization.capacity',target,case_ref,'allowed',grant_epoch,operation,new_capacity);
 RETURN audit_id;
END $$;
REVOKE ALL ON FUNCTION backoffice.set_seat_capacity(uuid,integer,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION backoffice.set_seat_capacity(uuid,integer,text,text,uuid) TO saas_cook_bo_query;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 34 THEN
  RAISE EXCEPTION 'Unsupported Backoffice schema pair';
 END IF;
END $$;
