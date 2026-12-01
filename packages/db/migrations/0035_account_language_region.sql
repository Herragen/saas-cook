ALTER TABLE "identity"."user" ADD COLUMN "ui_locale" text;--> statement-breakpoint
ALTER TABLE "identity"."user" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "identity"."user" ADD COLUMN "region_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "identity"."user" ADD CONSTRAINT "user_region_check" CHECK (("identity"."user"."region_version" = 0 AND "identity"."user"."ui_locale" IS NULL AND "identity"."user"."time_zone" IS NULL) OR
				("identity"."user"."region_version" > 0 AND "identity"."user"."ui_locale" IS NOT NULL AND "identity"."user"."ui_locale" IN ('en','es','fr','de')
				AND "identity"."user"."time_zone" IS NOT NULL AND length("identity"."user"."time_zone") BETWEEN 1 AND 100));
--> statement-breakpoint
-- Keep personal region values out of the deletion tombstone. Freeze retains them.
CREATE FUNCTION identity.clear_deleted_region() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 NEW.ui_locale := NULL;
 NEW.time_zone := NULL;
 NEW.region_version := 0;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION identity.clear_deleted_region() FROM PUBLIC;
CREATE TRIGGER user_clear_deleted_region BEFORE UPDATE OF lifecycle_status ON identity."user"
FOR EACH ROW WHEN (NEW.lifecycle_status = 'deleted') EXECUTE FUNCTION identity.clear_deleted_region();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION foundation.personal_export(p_user text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,foundation,identity AS $$
 SELECT jsonb_build_object(
   'id',u.id,'name',u.name,'email',u.email,'emailVerified',u.email_verified,'theme',u.theme_mode,
   'region',jsonb_build_object('language',u.ui_locale,'timeZone',u.time_zone),
   'notifications',(SELECT jsonb_build_object('email',p.email,'inApp',p.in_app,'locale',p.locale,'suppressed',p.email_suppressed) FROM foundation.notification_preferences p WHERE p.user_id=u.id),
   'analytics',(SELECT enabled FROM foundation.analytics_preferences WHERE subject_kind='account' AND subject_id=u.id)
 ) FROM identity."user" u WHERE u.id=p_user AND u.lifecycle_status='active'
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF (SELECT count(*) FROM drizzle.__drizzle_migrations) NOT IN (34, 35, 36) THEN
  RAISE EXCEPTION 'Unsupported Backoffice schema pair';
 END IF;
END $$;
