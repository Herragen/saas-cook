ALTER TABLE "tenancy"."projects" DROP CONSTRAINT "projects_status";--> statement-breakpoint
ALTER TABLE "tenancy"."projects" ADD CONSTRAINT "projects_status" CHECK (status IN ('active','inactive','completed','archived'));--> statement-breakpoint
--> statement-breakpoint
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 33 THEN
    RAISE EXCEPTION 'Unsupported Backoffice schema pair';
  END IF;
END
$$;
