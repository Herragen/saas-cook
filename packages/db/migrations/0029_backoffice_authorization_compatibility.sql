-- Reviewed additive authorization metadata/recovery functions do not change
-- staff identity, organization metadata or staff grant semantics. Keep the exact
-- schema gate; unknown later migrations must still require explicit review.
CREATE OR REPLACE FUNCTION backoffice.assert_compatibility() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 30 THEN
 RAISE EXCEPTION 'Unsupported Backoffice schema pair';
 END IF;
END $$;
