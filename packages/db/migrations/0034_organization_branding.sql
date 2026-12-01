ALTER TABLE "tenancy"."organizations" ADD COLUMN "brand_primary_color" text;--> statement-breakpoint
ALTER TABLE "tenancy"."organizations" ADD COLUMN "brand_secondary_color" text;--> statement-breakpoint
ALTER TABLE "tenancy"."organizations" ADD COLUMN "brand_accent_color" text;--> statement-breakpoint
ALTER TABLE "tenancy"."organizations" ADD COLUMN "branding_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenancy"."organizations" ADD CONSTRAINT "organizations_branding_check" CHECK (("tenancy"."organizations"."branding_version" = 0 AND num_nonnulls("tenancy"."organizations"."brand_primary_color", "tenancy"."organizations"."brand_secondary_color", "tenancy"."organizations"."brand_accent_color") = 0) OR
					("tenancy"."organizations"."branding_version" > 0 AND num_nonnulls("tenancy"."organizations"."brand_primary_color", "tenancy"."organizations"."brand_secondary_color", "tenancy"."organizations"."brand_accent_color") = 3 AND
					"tenancy"."organizations"."brand_primary_color" ~ '^#[0-9a-f]{6}$' AND "tenancy"."organizations"."brand_secondary_color" ~ '^#[0-9a-f]{6}$' AND "tenancy"."organizations"."brand_accent_color" ~ '^#[0-9a-f]{6}$'));
--> statement-breakpoint
-- This additive customer schema preserves the existing Backoffice capabilities.
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF (SELECT count(*) FROM drizzle.__drizzle_migrations) NOT IN (34, 35) THEN
  RAISE EXCEPTION 'Unsupported Backoffice schema pair';
 END IF;
END $$;
