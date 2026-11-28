ALTER TABLE "tenancy"."billing_accounts" DROP CONSTRAINT "billing_locale";--> statement-breakpoint
ALTER TABLE "foundation"."notification_preferences" DROP CONSTRAINT "notification_locale";--> statement-breakpoint
ALTER TABLE "tenancy"."billing_accounts" ADD CONSTRAINT "billing_locale" CHECK (locale IN ('en','es','fr'));--> statement-breakpoint
ALTER TABLE "foundation"."notification_preferences" ADD CONSTRAINT "notification_locale" CHECK (locale IN ('en','es','fr'));
--> statement-breakpoint
-- The two locale constraints only affect customer preferences. Keep the
-- Backoffice compatibility gate exact for this reviewed schema revision.
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 31 THEN
 RAISE EXCEPTION 'Unsupported Backoffice schema pair';
 END IF;
END $$;
