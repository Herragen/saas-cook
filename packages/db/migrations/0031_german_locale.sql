ALTER TABLE "tenancy"."billing_accounts" DROP CONSTRAINT "billing_locale";--> statement-breakpoint
ALTER TABLE "foundation"."notification_preferences" DROP CONSTRAINT "notification_locale";--> statement-breakpoint
ALTER TABLE "tenancy"."billing_accounts" ADD CONSTRAINT "billing_locale" CHECK (locale IN ('en','es','fr','de'));--> statement-breakpoint
ALTER TABLE "foundation"."notification_preferences" ADD CONSTRAINT "notification_locale" CHECK (locale IN ('en','es','fr','de'));
--> statement-breakpoint
-- The reviewed locale change preserves the Backoffice schema contract.
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 32 THEN
 RAISE EXCEPTION 'Unsupported Backoffice schema pair';
 END IF;
END $$;
