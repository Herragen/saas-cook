CREATE TABLE "tenancy"."project_domains" (
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"hostname" text NOT NULL,
	CONSTRAINT "project_domains_organization_id_hostname_pk" PRIMARY KEY("organization_id","hostname"),
	CONSTRAINT "project_domains_hostname" CHECK (length(hostname) <= 253 AND hostname ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?([.][a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
);
--> statement-breakpoint
ALTER TABLE "tenancy"."project_domains" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE "tenancy"."project_page_paths" (
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"page_id" uuid NOT NULL,
	"path" text NOT NULL,
	CONSTRAINT "project_page_paths_organization_id_project_id_path_pk" PRIMARY KEY("organization_id","project_id","path"),
	CONSTRAINT "project_page_paths_normalized" CHECK (length(path) <= 2048 AND (path = '/' OR (path ~ '^/[^/]' AND right(path, 1) <> '/')) AND path !~ '[?#]')
);
--> statement-breakpoint
ALTER TABLE "tenancy"."project_page_paths" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE "tenancy"."project_pages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"draft_path" text NOT NULL,
	"draft" jsonb NOT NULL,
	"live_path" text,
	"live" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_pages_org_project_id" UNIQUE("organization_id","project_id","id"),
	CONSTRAINT "project_pages_live_pair" CHECK (live IS NULL OR live_path IS NOT NULL),
	CONSTRAINT "project_pages_version" CHECK (version > 0)
);
--> statement-breakpoint
ALTER TABLE "tenancy"."project_pages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tenancy"."projects" ADD COLUMN "primary_domain" text;
--> statement-breakpoint
ALTER TABLE "tenancy"."project_domains" ADD CONSTRAINT "project_domains_organization_id_project_id_projects_organization_id_id_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "tenancy"."projects"("organization_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tenancy"."project_page_paths" ADD CONSTRAINT "project_page_paths_organization_id_project_id_page_id_project_pages_organization_id_project_id_id_fk" FOREIGN KEY ("organization_id","project_id","page_id") REFERENCES "tenancy"."project_pages"("organization_id","project_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tenancy"."project_pages" ADD CONSTRAINT "project_pages_organization_id_project_id_projects_organization_id_id_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "tenancy"."projects"("organization_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "project_domains_project" ON "tenancy"."project_domains" USING btree ("organization_id","project_id");
--> statement-breakpoint
CREATE INDEX "project_page_paths_page" ON "tenancy"."project_page_paths" USING btree ("organization_id","project_id","page_id");
--> statement-breakpoint
CREATE POLICY "migration_control" ON "tenancy"."project_domains" AS PERMISSIVE FOR ALL TO "saas_cook_migrator" USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "tenancy"."project_domains" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id',true),'')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id',true),'')::uuid);
--> statement-breakpoint
CREATE POLICY "migration_control" ON "tenancy"."project_page_paths" AS PERMISSIVE FOR ALL TO "saas_cook_migrator" USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "tenancy"."project_page_paths" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id',true),'')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id',true),'')::uuid);
--> statement-breakpoint
CREATE POLICY "migration_control" ON "tenancy"."project_pages" AS PERMISSIVE FOR ALL TO "saas_cook_migrator" USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "tenancy"."project_pages" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id',true),'')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id',true),'')::uuid);
--> statement-breakpoint
ALTER TABLE tenancy.project_domains FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.project_pages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.project_page_paths FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON tenancy.project_domains TO saas_cook_web, saas_cook_worker;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON tenancy.project_pages, tenancy.project_page_paths TO saas_cook_web;
--> statement-breakpoint
-- Deferred references allow the resource and its claim to be written together.
ALTER TABLE tenancy.project_domains ADD CONSTRAINT project_domains_claim
  UNIQUE (organization_id, project_id, hostname);
--> statement-breakpoint
ALTER TABLE tenancy.projects ADD CONSTRAINT projects_primary_domain_claim
  FOREIGN KEY (organization_id, id, primary_domain)
  REFERENCES tenancy.project_domains (organization_id, project_id, hostname) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE tenancy.project_page_paths ADD CONSTRAINT project_page_paths_claim
  UNIQUE (organization_id, project_id, page_id, path);
--> statement-breakpoint
ALTER TABLE tenancy.project_pages ADD CONSTRAINT project_pages_draft_claim
  FOREIGN KEY (organization_id, project_id, id, draft_path)
  REFERENCES tenancy.project_page_paths (organization_id, project_id, page_id, path) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE tenancy.project_pages ADD CONSTRAINT project_pages_live_claim
  FOREIGN KEY (organization_id, project_id, id, live_path)
  REFERENCES tenancy.project_page_paths (organization_id, project_id, page_id, path) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "tenancy"."project_pages" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;
--> statement-breakpoint
ALTER TABLE "tenancy"."project_pages" ADD COLUMN "include_subpages" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "tenancy"."project_pages" ADD CONSTRAINT "project_pages_status" CHECK (status IN ('active','inactive','archived'));
--> statement-breakpoint
ALTER TABLE "tenancy"."project_pages" ADD COLUMN "published_draft_digest" "bytea";
--> statement-breakpoint
ALTER TABLE "tenancy"."project_pages" ADD COLUMN "draft_changed_after_publish" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE tenancy.projects
  ADD COLUMN domains_claimed boolean GENERATED ALWAYS AS (deleted_at IS NULL) STORED NOT NULL,
  ADD CONSTRAINT projects_org_id_domains_claimed UNIQUE (organization_id, id, domains_claimed);
--> statement-breakpoint
ALTER TABLE tenancy.project_domains ADD COLUMN claimed boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE tenancy.projects DROP CONSTRAINT projects_primary_domain_claim;
--> statement-breakpoint
ALTER TABLE tenancy.project_domains
  DROP CONSTRAINT project_domains_claim,
  DROP CONSTRAINT project_domains_organization_id_hostname_pk,
  DROP CONSTRAINT project_domains_organization_id_project_id_projects_organization_id_id_fk,
  ADD CONSTRAINT project_domains_organization_id_project_id_hostname_pk PRIMARY KEY (organization_id, project_id, hostname),
  ADD CONSTRAINT project_domains_project_claim_state FOREIGN KEY (organization_id, project_id, claimed)
    REFERENCES tenancy.projects (organization_id, id, domains_claimed) ON DELETE CASCADE ON UPDATE CASCADE;
--> statement-breakpoint
DROP INDEX tenancy.project_domains_project;
--> statement-breakpoint
CREATE UNIQUE INDEX project_domains_claimed_hostname
  ON tenancy.project_domains (organization_id, hostname) WHERE claimed;
--> statement-breakpoint
ALTER TABLE tenancy.projects ADD CONSTRAINT projects_primary_domain_claim
  FOREIGN KEY (organization_id, id, primary_domain)
  REFERENCES tenancy.project_domains (organization_id, project_id, hostname) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
-- The nearest active published ancestor can extend delivery. An exact
-- publication takes precedence, even when it is disabled or unpublished.
CREATE FUNCTION tenancy.website_delivery(p_project uuid, p_hostname text, p_path text)
RETURNS TABLE(workflow jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  WITH RECURSIVE paths(path) AS (
    SELECT p_path
    UNION ALL
    SELECT coalesce(nullif(regexp_replace(path, '/[^/]*$', ''), ''), '/')
    FROM paths
    WHERE path <> '/' AND left(path, 1) = '/'
  )
  SELECT delivery.workflow
  FROM tenancy.projects p
  JOIN tenancy.organizations o ON o.id = p.organization_id AND o.status = 'active'
  JOIN tenancy.project_domains d ON d.organization_id = p.organization_id AND d.project_id = p.id
  LEFT JOIN LATERAL (
    SELECT CASE WHEN page.status = 'active' THEN page.live END AS workflow
    FROM paths
    JOIN tenancy.project_page_paths claim
      ON claim.organization_id = p.organization_id AND claim.project_id = p.id AND claim.path = paths.path
    JOIN tenancy.project_pages page
      ON page.organization_id = claim.organization_id AND page.project_id = claim.project_id
      AND page.id = claim.page_id AND page.live_path = claim.path
    WHERE p.status NOT IN ('inactive','archived')
      AND (paths.path = p_path OR (page.status = 'active' AND page.include_subpages AND page.live IS NOT NULL))
    ORDER BY length(paths.path) DESC
    LIMIT 1
  ) delivery ON true
  WHERE p.id = p_project AND p.deleted_at IS NULL AND p.primary_domain IS NOT NULL
    AND d.hostname = p_hostname
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tenancy.website_delivery(uuid,text,text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION tenancy.website_delivery(uuid,text,text) TO saas_cook_web;
--> statement-breakpoint
-- This customer-only change preserves the staff schema and grants.
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF (SELECT count(*) FROM drizzle.__drizzle_migrations) NOT IN (34, 35, 36, 37) THEN
    RAISE EXCEPTION 'Unsupported Backoffice schema pair';
  END IF;
END
$$;
