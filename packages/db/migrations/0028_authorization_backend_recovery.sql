-- A backend switch is not recovery. Recovery alone may republish a restored
-- application binding using the independently retained backend and generation.
CREATE FUNCTION foundation.recovery_publish(p_epoch uuid,p_store text,p_model text,p_hash text,p_backend text,p_generation bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,foundation,tenancy AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM foundation.recovery_state WHERE epoch=p_epoch) THEN RAISE EXCEPTION 'Recovery reset required'; END IF;
 IF p_backend NOT IN ('rbac','openfga') OR p_backend IS NULL OR p_generation IS NULL OR p_generation<1
 OR (p_backend='rbac' AND (p_store IS NOT NULL OR p_model IS NOT NULL))
 OR (p_backend='openfga' AND (p_store IS NULL OR p_model IS NULL)) THEN RAISE EXCEPTION 'Invalid recovery policy binding'; END IF;
 UPDATE foundation.installation SET recovery_epoch=p_epoch,backend=p_backend,authorization_generation=p_generation;
 UPDATE tenancy.authorization_revisions SET recovery_epoch=p_epoch,store_id=p_store,model_id=p_model,model_hash=p_hash,evaluation_mode=CASE WHEN p_backend='rbac' THEN 'rbac-v1' ELSE 'contextual-v1' END,ready=true,applied_revision=desired_revision,updated_at=clock_timestamp();
 UPDATE foundation.recovery_state SET stage='published' WHERE epoch=p_epoch;
END $$;
REVOKE ALL ON FUNCTION foundation.recovery_publish(uuid,text,text,text,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION foundation.recovery_publish(uuid,text,text,text,text,bigint) TO saas_cook_recovery;
