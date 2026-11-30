CREATE TABLE "tenancy"."project_domains" (
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"hostname" text NOT NULL,
	"claimed" boolean DEFAULT true NOT NULL,
	CONSTRAINT "project_domains_organization_id_project_id_hostname_pk" PRIMARY KEY("organization_id","project_id","hostname"),
	CONSTRAINT "project_domains_hostname" CHECK (length(hostname) <= 253 AND hostname ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?([.][a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
);
--> statement-breakpoint
ALTER TABLE "tenancy"."project_domains" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenancy"."projects" DROP CONSTRAINT "projects_status";--> statement-breakpoint
ALTER TABLE "tenancy"."projects" ADD COLUMN "primary_domain" text;--> statement-breakpoint
ALTER TABLE "tenancy"."projects" ADD COLUMN "domains_claimed" boolean GENERATED ALWAYS AS (deleted_at IS NULL) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "tenancy"."projects" ADD CONSTRAINT "projects_org_id_domains_claimed" UNIQUE("organization_id","id","domains_claimed");--> statement-breakpoint
ALTER TABLE "tenancy"."project_domains" ADD CONSTRAINT "project_domains_project_claim_state" FOREIGN KEY ("organization_id","project_id","claimed") REFERENCES "tenancy"."projects"("organization_id","id","domains_claimed") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "project_domains_claimed_hostname" ON "tenancy"."project_domains" USING btree ("organization_id","hostname") WHERE "tenancy"."project_domains"."claimed";--> statement-breakpoint
ALTER TABLE "tenancy"."projects" ADD CONSTRAINT "projects_status" CHECK (status IN ('active','inactive','completed','archived'));--> statement-breakpoint
CREATE POLICY "migration_control" ON "tenancy"."project_domains" AS PERMISSIVE FOR ALL TO "saas_cook_migrator" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "tenancy"."project_domains" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id',true),'')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id',true),'')::uuid);
--> statement-breakpoint
ALTER TABLE tenancy.project_domains FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON tenancy.project_domains TO saas_cook_web, saas_cook_worker;
--> statement-breakpoint
-- Write the Project and replace its hostname claims in the same transaction.
ALTER TABLE tenancy.projects ADD CONSTRAINT projects_primary_domain_claim
  FOREIGN KEY (organization_id, id, primary_domain)
  REFERENCES tenancy.project_domains (organization_id, project_id, hostname) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 33 THEN
    RAISE EXCEPTION 'Unsupported Backoffice schema pair';
  END IF;
END
$$;
