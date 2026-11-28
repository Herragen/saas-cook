ALTER TABLE "tenancy"."authorization_revisions" DROP CONSTRAINT "authorization_revisions_evaluation_mode_check";--> statement-breakpoint
ALTER TABLE "tenancy"."authorization_revisions" ALTER COLUMN "store_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tenancy"."authorization_revisions" ALTER COLUMN "model_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "foundation"."installation" ADD COLUMN "backend" text DEFAULT 'openfga' NOT NULL;--> statement-breakpoint
ALTER TABLE "foundation"."installation" ADD COLUMN "authorization_generation" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenancy"."authorization_revisions" ADD CONSTRAINT "authorization_revisions_backend_binding_check" CHECK ((evaluation_mode='rbac-v1' AND store_id IS NULL AND model_id IS NULL) OR (evaluation_mode='contextual-v1' AND store_id IS NOT NULL AND model_id IS NOT NULL));--> statement-breakpoint
ALTER TABLE "tenancy"."authorization_revisions" ADD CONSTRAINT "authorization_revisions_evaluation_mode_check" CHECK (evaluation_mode IN ('contextual-v1','rbac-v1'));--> statement-breakpoint
ALTER TABLE "foundation"."installation" ADD CONSTRAINT "installation_backend_check" CHECK (backend IN ('rbac','openfga'));--> statement-breakpoint
ALTER TABLE "foundation"."installation" ADD CONSTRAINT "installation_authorization_generation_check" CHECK (authorization_generation > 0);